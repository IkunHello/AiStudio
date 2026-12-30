import asyncio
import io
import json
import mimetypes
import random
import re
import secrets
import shutil
import time
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import (
    Depends,
    FastAPI,
    File,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from adapters.comfyui import (
    execute_comfyui_workflow,
    free_comfyui_vram,
    interrupt_comfyui,
    upload_image_to_comfyui,
)
from adapters.dify import openai_chat_passthrough, stream_dify_chat
from adapters.gsplat_worker import run_3dgs_pipeline
from adapters.ollama import (
    evict_all_idle_ollama_models,
    force_unload_ollama_model,
    list_running_ollama_models,
    preload_ollama_model,
)
from adapters.voice import synthesize_speech_edge_tts, transcribe_audio_cpu
from collectors.hardware import HardwareCollector
from core.auth import require_owner, resolve_role, verify_internal_secret
from core.config import settings
from core.db import StudioDatabase
from core.gpu_lock import gpu_mutex
from core.models_catalog import SERVER_MODELS, find_model
from guard.engine import DEFAULT_GUARD_POLICY, evaluate_server_guard

db = StudioDatabase()
collector = HardwareCollector()
active_ws_clients: set[WebSocket] = set()
running_jobs: dict[str, asyncio.Task[Any]] = {}
thermal_state: dict[str, Any] = {"tripped": False, "reasons": []}


def get_policy() -> dict[str, Any]:
    saved = db.get_kv("guard_policy", {})
    return {**DEFAULT_GUARD_POLICY, **saved}


def get_routing() -> dict[str, Any]:
    default = {
        "mode": "auto-hybrid",
        "heavyMediaCloudFallback": True,
        "todayCloudCostCny": 0.0,
        "monthlyBudgetCny": 35.0,
        "difyConnected": bool(settings.dify_api_key),
        "litellmConnected": True,
        "comfyuiQueueLen": 0,
    }
    saved = db.get_kv("routing_state", {})
    return {**default, **saved}


def get_current_hardware() -> tuple[dict[str, Any], dict[str, Any]]:
    policy = get_policy()
    snap, point = collector.collect(
        active_task_id=gpu_mutex.active_task_id,
        active_task_name=gpu_mutex.active_task_name,
        game_mode=bool(policy.get("gameMode")),
        thermal_tripped=bool(thermal_state["tripped"]),
        thermal_reasons=list(thermal_state["reasons"]),
        vram_safety_margin_gb=float(policy.get("vramSafetyMarginGb", 1.0)),
    )
    gpu_temp = snap["gpu"]["tempC"]["value"]
    if gpu_temp is not None:
        if not thermal_state["tripped"] and gpu_temp >= float(policy["gpuTempTripC"]):
            thermal_state["tripped"] = True
            thermal_state["reasons"] = [f"GPU 温度 {gpu_temp}°C ≥ 熔断线 {policy['gpuTempTripC']}°C"]
        elif thermal_state["tripped"] and gpu_temp <= float(policy["gpuTempRecoverC"]):
            thermal_state["tripped"] = False
            thermal_state["reasons"] = []
    return snap, point


async def telemetry_broadcaster() -> None:
    tick_count = 0
    while True:
        try:
            snap, point = get_current_hardware()
            tick_count += 1
            if tick_count % 5 == 0:
                db.record_sample(point)
            if active_ws_clients:
                payload = json.dumps(
                    {
                        "hardware": snap,
                        "telemetryPoint": point,
                        "tasks": db.list_tasks(limit=25),
                        "assets": db.list_assets(limit=40),
                        "routing": get_routing(),
                    },
                    ensure_ascii=False,
                )
                dead: list[WebSocket] = []
                for ws in list(active_ws_clients):
                    try:
                        await ws.send_text(payload)
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    active_ws_clients.discard(ws)
        except Exception:
            pass
        await asyncio.sleep(1.0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(telemetry_broadcaster())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(title="Kun AI Studio v3 BFF", version="3.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class GuardCheckBody(BaseModel):
    actionType: str = "run-task"
    modelId: str
    taskCategory: str | None = None
    params: dict[str, Any] | None = None


class ChatStreamBody(BaseModel):
    prompt: str
    modelId: str = "deepseek-chat-cloud"
    routeMode: str = "auto-hybrid"
    voiceInput: bool = False


class SubmitTaskBody(BaseModel):
    category: str
    modelId: str
    prompt: str
    params: dict[str, Any] | None = None


class DemoTokenBody(BaseModel):
    label: str = "Portfolio Interview Demo"
    max_quota: int = 20


class VoiceSynthesizeBody(BaseModel):
    text: str
    voice: str = "zh-CN-XiaoxiaoNeural"


@app.get("/health")
async def health() -> dict[str, Any]:
    snap, _ = get_current_hardware()
    return {
        "status": "ok",
        "version": "3.1.0",
        "gpu": snap["gpu"]["name"],
        "vramUsedGb": snap["gpu"]["vramUsedGb"],
        "vramTotalGb": snap["gpu"]["vramTotalGb"],
        "gpuLocked": gpu_mutex.is_locked,
    }


@app.get("/api/v1/telemetry/history")
async def telemetry_history(limit: int = Query(default=60, ge=1, le=240)) -> list[dict[str, Any]]:
    samples = db.list_recent_samples(limit=limit)
    if not samples:
        _, point = get_current_hardware()
        return [point]
    return samples


@app.get("/api/v1/auth/me")
async def auth_me(
    request: Request,
    authorization: str | None = Header(default=None),
    demo_token: str | None = Query(default=None),
) -> dict[str, Any]:
    role, tok = resolve_role(request=request, authorization=authorization, demo_token=demo_token)
    if role == "demo" and tok:
        info = db.verify_demo_token(tok)
        if not info:
            return {"role": "anonymous", "demoInfo": None}
        return {"role": "demo", "demoInfo": info}
    return {"role": role, "demoInfo": None}


@app.websocket("/ws/live")
async def ws_live(websocket: WebSocket) -> None:
    await websocket.accept()
    active_ws_clients.add(websocket)
    try:
        snap, point = get_current_hardware()
        await websocket.send_json(
            {
                "hardware": snap,
                "telemetryPoint": point,
                "tasks": db.list_tasks(limit=25),
                "assets": db.list_assets(limit=40),
                "routing": get_routing(),
            }
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        active_ws_clients.discard(websocket)
    except Exception:
        active_ws_clients.discard(websocket)


@app.post("/api/v1/guard/check")
async def guard_check(body: GuardCheckBody) -> dict[str, Any]:
    snap, _ = get_current_hardware()
    result = evaluate_server_guard(body.model_dump(), snap, get_policy(), SERVER_MODELS)
    db.log_guard_audit(
        body.actionType,
        body.modelId,
        result["allowed"],
        result["blockers"][0]["title"] if result["blockers"] else "ok",
    )
    return result


@app.patch("/api/v1/guard/policy", dependencies=[Depends(require_owner)])
async def update_guard_policy(patch: dict[str, Any]) -> dict[str, Any]:
    merged = {**get_policy(), **patch}
    db.set_kv("guard_policy", merged)
    return merged


@app.post("/api/v1/routing/mode", dependencies=[Depends(require_owner)])
async def update_routing_mode(patch: dict[str, Any]) -> dict[str, Any]:
    merged = {**get_routing(), **patch}
    db.set_kv("routing_state", merged)
    return merged


@app.get("/api/v1/models")
async def list_models() -> list[dict[str, Any]]:
    running_tags = set(await list_running_ollama_models())
    result = []
    for m in SERVER_MODELS:
        copy_m = dict(m)
        if copy_m.get("engine") == "ollama" and copy_m.get("ollamaModel"):
            tag = str(copy_m["ollamaModel"])
            if running_tags:
                copy_m["loaded"] = any(rt.startswith(tag) for rt in running_tags)
        result.append(copy_m)
    return result


@app.post("/api/v1/models/{model_id}/load", dependencies=[Depends(require_owner)])
async def load_model(model_id: str) -> dict[str, Any]:
    model = find_model(model_id)
    if not model:
        raise HTTPException(status_code=404, detail="Model not found")
    snap, _ = get_current_hardware()
    guard = evaluate_server_guard(
        {"actionType": "load-model", "modelId": model_id}, snap, get_policy(), SERVER_MODELS
    )
    if not guard["allowed"]:
        raise HTTPException(status_code=409, detail=guard)

    preloaded = False
    if model.get("engine") == "ollama":
        preloaded = await preload_ollama_model(model_id)
    model["loaded"] = True
    return {"ok": True, "modelId": model_id, "ollamaPreloaded": preloaded}


@app.post("/api/v1/models/{model_id}/unload", dependencies=[Depends(require_owner)])
async def unload_model(model_id: str) -> dict[str, Any]:
    unloaded_ollama = await force_unload_ollama_model(model_id)
    freed_comfy = await free_comfyui_vram()
    model = find_model(model_id)
    if model and model.get("computeSource") == "local-4070ti":
        model["loaded"] = False
    return {"ok": True, "modelId": model_id, "ollamaUnloaded": unloaded_ollama, "comfyFreed": freed_comfy}


@app.post("/api/v1/emergency-stop", dependencies=[Depends(require_owner)])
async def emergency_stop() -> dict[str, Any]:
    for tid, job in list(running_jobs.items()):
        if not job.done():
            job.cancel()
        running_jobs.pop(tid, None)
    evicted = await evict_all_idle_ollama_models()
    comfy_stopped = await interrupt_comfyui()
    comfy_freed = await free_comfyui_vram()
    for m in SERVER_MODELS:
        if m.get("computeSource") == "local-4070ti" and m.get("vramBaseGb", 0) > 0:
            m["loaded"] = False
    return {
        "ok": True,
        "evictedOllamaCount": evicted,
        "comfyInterrupted": comfy_stopped,
        "comfyFreed": comfy_freed,
    }


@app.get("/api/v1/chat/history")
async def get_chat_history() -> list[dict[str, Any]]:
    return db.list_chat_messages(limit=80)


@app.delete("/api/v1/chat/history", dependencies=[Depends(require_owner)])
async def delete_chat_history() -> dict[str, bool]:
    db.clear_chat_messages()
    return {"ok": True}


@app.post("/api/v1/chat/stream")
async def chat_stream(
    body: ChatStreamBody,
    request: Request,
    authorization: str | None = Header(default=None),
    demo_token: str | None = Query(default=None),
) -> StreamingResponse:
    role, tok = resolve_role(request=request, authorization=authorization, demo_token=demo_token)
    if role == "anonymous":
        raise HTTPException(status_code=401, detail="Authentication required for chat streaming.")
    if role == "demo":
        if not tok:
            raise HTTPException(status_code=401, detail="Invalid demo token.")
        ok, msg = db.consume_demo_token(tok)
        if not ok:
            raise HTTPException(status_code=429, detail=msg)

    model = find_model(body.modelId)
    if model and model.get("computeSource") == "local-4070ti":
        snap, _ = get_current_hardware()
        verdict = evaluate_server_guard(
            {"actionType": "run-task", "modelId": body.modelId},
            snap,
            get_policy(),
            SERVER_MODELS,
        )
        if not verdict["allowed"]:
            raise HTTPException(status_code=409, detail=verdict)

    now_ms = int(time.time() * 1000)
    history = [
        {"role": m["role"], "content": m["content"]}
        for m in db.list_chat_messages(limit=16)
        if m["role"] in ("user", "assistant")
    ]
    if role == "owner":
        db.save_chat_message(
            {
                "id": f"u-{now_ms}",
                "role": "user",
                "content": body.prompt,
                "voiceInput": body.voiceInput,
                "createdAt": now_ms,
            }
        )

    def _persist_assistant(full_text: str) -> None:
        if role == "owner":
            db.save_chat_message(
                {
                    "id": f"a-{now_ms + 1}",
                    "role": "assistant",
                    "content": full_text,
                    "modelName": model["name"] if model else body.modelId,
                    "routeSource": model.get("computeSource", "cloud-api") if model else "cloud-api",
                    "createdAt": now_ms + 1,
                }
            )

    return StreamingResponse(
        stream_dify_chat(
            prompt=body.prompt,
            route_mode=body.routeMode,
            model_id=body.modelId,
            history=history,
            on_complete=_persist_assistant,
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/v1/chat/completions")
async def openai_compat_chat(
    payload: dict[str, Any],
    request: Request,
    authorization: str | None = Header(default=None),
) -> Any:
    """OpenAI-compatible /v1/chat/completions endpoint protected by Resource Guard."""
    role, tok = resolve_role(request=request, authorization=authorization)
    if role == "anonymous":
        raise HTTPException(status_code=401, detail="Invalid API key / Owner token.")
    if role == "demo" and tok:
        ok, msg = db.consume_demo_token(tok)
        if not ok:
            raise HTTPException(status_code=429, detail=msg)

    model_id = str(payload.get("model") or "deepseek-chat-cloud")
    model = find_model(model_id)
    if model and model.get("computeSource") == "local-4070ti":
        snap, _ = get_current_hardware()
        verdict = evaluate_server_guard(
            {"actionType": "run-task", "modelId": model_id}, snap, get_policy(), SERVER_MODELS
        )
        if not verdict["allowed"]:
            raise HTTPException(status_code=409, detail=verdict)

    return await openai_chat_passthrough(payload)


def _resolve_uploaded_file(upload_id: str | None) -> Path | None:
    if not upload_id:
        return None
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", upload_id)
    if not safe_id:
        return None
    uploads_dir = settings.data_dir / "uploads"
    matches = sorted(uploads_dir.glob(f"{safe_id}_*"))
    return matches[0] if matches else None


async def _execute_async_job(task: dict[str, Any], model: dict[str, Any]) -> None:
    is_local = model.get("computeSource") == "local-4070ti"
    policy = get_policy()

    async def _run() -> None:
        task["status"] = "running"
        task["progressPct"] = 10
        task["stepLabel"] = "已获取执行资源，启动管线..."
        db.save_task(task)

        if is_local and policy.get("autoEvictIdleOllama"):
            await evict_all_idle_ollama_models()

        now_ms = int(time.time() * 1000)
        asset_id = f"asset-{now_ms}"
        ym = time.strftime("%Y-%m")
        rel_dir = f"{ym}/{asset_id}"
        out_dir = settings.data_dir / "assets" / rel_dir
        out_dir.mkdir(parents=True, exist_ok=True)
        params = task.get("params") or {}

        async def on_prog(pct: int, label: str) -> None:
            task["progressPct"] = pct
            task["stepLabel"] = label
            db.save_task(task)

        try:
            if task["category"] == "3dgs":
                uploaded = _resolve_uploaded_file(params.get("uploadId"))
                target_video = out_dir / (uploaded.name if uploaded else "input.mp4")
                if uploaded and uploaded.exists():
                    shutil.copy2(uploaded, target_video)

                outputs = await run_3dgs_pipeline(
                    video_path=target_video,
                    output_dir=out_dir,
                    max_frames=int(params.get("splatFrames", 120)),
                    on_progress=on_prog,
                )
                preview_splat = outputs["preview_splat"]
                raw_ply = outputs["raw_ply"]
                db.save_asset(
                    {
                        "id": asset_id,
                        "taskId": task["id"],
                        "kind": "3dgs",
                        "title": task["prompt"][:36] or task["title"],
                        "prompt": task["prompt"],
                        "modelName": task["modelName"],
                        "computeSource": task["computeSource"],
                        "relDir": rel_dir,
                        "previewRel": preview_splat.name,
                        "rawRel": raw_ply.name,
                        "ue5ExportReady": True,
                        "metrics": {
                            "fileSizeMb": outputs["file_size_mb"],
                            "splatCount": outputs["splat_count"],
                            "peakVramGb": task["estimatedVramGb"],
                        },
                        "createdAt": now_ms,
                    }
                )
            else:
                template_map = {
                    "image": "text2img_api.json",
                    "video": "video_wan_api.json",
                    "3d": "hunyuan3d_glb_api.json",
                }
                res_parts = str(params.get("resolution", "1024x1024")).split("x")
                width = int(res_parts[0]) if len(res_parts) == 2 and res_parts[0].isdigit() else 1024
                height = int(res_parts[1]) if len(res_parts) == 2 and res_parts[1].isdigit() else 1024
                replacements = {
                    "PROMPT": task["prompt"],
                    "WIDTH": width,
                    "HEIGHT": height,
                    "STEPS": int(params.get("steps", 8)),
                    "FRAMES": int(params.get("durationSec", 5)) * 16 + 1,
                    "SEED": random.randint(1, 2**31 - 1),
                    "INPUT_IMAGE": str(params.get("comfyImageName") or params.get("inputImage") or "reference.png"),
                }

                comfy_result = None
                template_name = template_map.get(task["category"])
                if is_local and template_name:
                    comfy_result = await execute_comfyui_workflow(
                        template_name=template_name,
                        replacements=replacements,
                        output_dir=out_dir,
                        on_progress=on_prog,
                    )

                if comfy_result is not None:
                    primary = comfy_result["primary_file"]
                    file_size_mb = comfy_result["file_size_mb"]
                    thumb_rel = primary.name if task["category"] == "image" else None
                else:
                    await asyncio.sleep(0.2)
                    ext = "glb" if task["category"] == "3d" else "mp4" if task["category"] == "video" else "png"
                    primary = out_dir / f"output.{ext}"
                    primary.write_text(
                        f"Kun AI Studio offline artifact placeholder for task {task['id']}\n",
                        encoding="utf-8",
                    )
                    file_size_mb = round(max(0.01, primary.stat().st_size / (1024 * 1024)), 2)
                    thumb_rel = None

                db.save_asset(
                    {
                        "id": asset_id,
                        "taskId": task["id"],
                        "kind": "glb" if task["category"] == "3d" else task["category"],
                        "title": task["prompt"][:36] or task["title"],
                        "prompt": task["prompt"],
                        "modelName": task["modelName"],
                        "computeSource": task["computeSource"],
                        "relDir": rel_dir,
                        "thumbnailRel": thumb_rel,
                        "previewRel": primary.name,
                        "rawRel": primary.name,
                        "ue5ExportReady": task["category"] == "3d",
                        "metrics": {
                            "fileSizeMb": file_size_mb,
                            "peakVramGb": task["estimatedVramGb"],
                            "resolution": f"{width}×{height}" if task["category"] in ("image", "video") else None,
                        },
                        "createdAt": now_ms,
                    }
                )

            task["status"] = "completed"
            task["progressPct"] = 100
            task["stepLabel"] = "已完成并归档至资产库"
            task["completedAt"] = int(time.time() * 1000)
            db.save_task(task)
        except asyncio.CancelledError:
            task["status"] = "cancelled"
            task["stepLabel"] = "任务已中止并释放显存锁"
            task["completedAt"] = int(time.time() * 1000)
            db.save_task(task)
            raise
        except Exception as exc:
            task["status"] = "failed"
            task["stepLabel"] = f"执行失败：{exc}"
            task["completedAt"] = int(time.time() * 1000)
            db.save_task(task)
        finally:
            running_jobs.pop(task["id"], None)

    if is_local and model.get("exclusiveGpu"):
        async with gpu_mutex.acquire(task["id"], task["title"]):
            await _run()
    else:
        await _run()


@app.post("/api/v1/tasks/upload-video", dependencies=[Depends(require_owner)])
async def upload_3dgs_video(file: UploadFile = File(...)) -> dict[str, Any]:
    """Streams phone capture videos (.mp4/.mov) to disk for local 3DGS reconstruction."""
    upload_id = f"vid_{int(time.time())}_{secrets.token_hex(3)}"
    orig_name = Path(file.filename or "capture.mp4").name
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", orig_name)
    dest = settings.data_dir / "uploads" / f"{upload_id}_{safe_name}"

    total_bytes = 0
    with dest.open("wb") as out:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
            total_bytes += len(chunk)

    return {
        "uploadId": upload_id,
        "filename": safe_name,
        "sizeMb": round(total_bytes / (1024 * 1024), 2),
    }


@app.post("/api/v1/tasks/upload-image", dependencies=[Depends(require_owner)])
async def upload_reference_image(file: UploadFile = File(...)) -> dict[str, Any]:
    """Uploads reference image for Hunyuan3D / Wan I2V and mirrors it to ComfyUI /upload/image."""
    upload_id = f"img_{int(time.time())}_{secrets.token_hex(3)}"
    orig_name = Path(file.filename or "reference.png").name
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", orig_name)
    raw = await file.read()
    dest = settings.data_dir / "uploads" / f"{upload_id}_{safe_name}"
    dest.write_bytes(raw)
    comfy_name = await upload_image_to_comfyui(raw, safe_name)
    return {
        "uploadId": upload_id,
        "filename": safe_name,
        "comfyName": comfy_name or safe_name,
        "sizeMb": round(len(raw) / (1024 * 1024), 2),
    }


@app.get("/api/v1/tasks")
async def list_tasks() -> list[dict[str, Any]]:
    return db.list_tasks(limit=50)


@app.post("/api/v1/tasks", dependencies=[Depends(require_owner)])
async def submit_task(body: SubmitTaskBody) -> dict[str, Any]:
    snap, _ = get_current_hardware()
    guard = evaluate_server_guard(
        {"actionType": "run-task", "modelId": body.modelId, "params": body.params},
        snap,
        get_policy(),
        SERVER_MODELS,
    )
    model = find_model(body.modelId)
    now_ms = int(time.time() * 1000)
    task_id = f"task-{now_ms}-{secrets.token_hex(3)}"

    if not guard["allowed"] or not model:
        blocked = {
            "id": task_id,
            "title": f"{body.modelId} · 拦截记录",
            "category": body.category,
            "modelId": body.modelId,
            "modelName": model["name"] if model else body.modelId,
            "computeSource": model.get("computeSource", "local-4070ti") if model else "local-4070ti",
            "prompt": body.prompt,
            "status": "blocked",
            "progressPct": 0,
            "stepLabel": "服务端防爆门禁拦截",
            "estimatedVramGb": guard["estimatedVramGb"],
            "estimatedRamGb": guard["estimatedRamGb"],
            "blockReason": guard["blockers"][0]["detail"] if guard["blockers"] else "Blocked",
            "params": body.params or {},
            "createdAt": now_ms,
        }
        db.save_task(blocked)
        raise HTTPException(status_code=409, detail={"task": blocked, "guard": guard})

    task = {
        "id": task_id,
        "title": f"{model['name']} · {body.category.upper()}",
        "category": body.category,
        "modelId": model["id"],
        "modelName": model["name"],
        "computeSource": model.get("computeSource", "local-4070ti"),
        "prompt": body.prompt,
        "status": "queued",
        "progressPct": 2,
        "stepLabel": "已入队，等待 GPU 锁与引擎启动...",
        "estimatedVramGb": guard["estimatedVramGb"],
        "estimatedRamGb": guard["estimatedRamGb"],
        "params": body.params or {},
        "createdAt": now_ms,
    }
    db.save_task(task)
    running_jobs[task_id] = asyncio.create_task(_execute_async_job(task, model))
    return {"ok": True, "task": task, "guard": guard}


@app.post("/api/v1/tasks/{task_id}/cancel", dependencies=[Depends(require_owner)])
async def cancel_task(task_id: str) -> dict[str, Any]:
    job = running_jobs.pop(task_id, None)
    if job and not job.done():
        job.cancel()
        await interrupt_comfyui()
    existing = next((t for t in db.list_tasks(limit=100) if t["id"] == task_id), None)
    if existing and existing["status"] in ("queued", "running"):
        existing["status"] = "cancelled"
        existing["stepLabel"] = "用户手动中止，已释放资源锁"
        existing["completedAt"] = int(time.time() * 1000)
        db.save_task(existing)
    return {"ok": True, "taskId": task_id}


@app.post("/api/v1/internal/dispatch/{kind}", dependencies=[Depends(verify_internal_secret)])
async def dify_internal_dispatch(kind: str, body: SubmitTaskBody) -> dict[str, Any]:
    body.category = kind
    return await submit_task(body)


@app.post("/api/v1/voice/transcribe", dependencies=[Depends(require_owner)])
async def voice_transcribe(file: UploadFile = File(...)) -> dict[str, Any]:
    content = await file.read()
    return await transcribe_audio_cpu(content, filename=file.filename or "voice.webm")


@app.post("/api/v1/voice/synthesize")
async def voice_synthesize(body: VoiceSynthesizeBody) -> Response:
    audio = await synthesize_speech_edge_tts(body.text, voice=body.voice)
    if not audio:
        raise HTTPException(status_code=503, detail="edge-tts not available in current environment")
    return Response(content=audio, media_type="audio/mpeg")


@app.get("/api/v1/assets")
async def list_assets(kind: str | None = Query(default=None)) -> list[dict[str, Any]]:
    return db.list_assets(kind=kind)


@app.get("/api/v1/assets/{asset_id}/file/{variant}")
async def stream_asset_file(asset_id: str, variant: str, request: Request) -> Response:
    asset = db.get_asset(asset_id)
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")

    rel_map = {
        "thumbnail": asset.get("thumbnailRel"),
        "preview": asset.get("previewRel"),
        "raw": asset.get("rawRel"),
    }
    filename = rel_map.get(variant)
    if not filename:
        raise HTTPException(status_code=404, detail="Variant not found")

    file_path = (settings.data_dir / "assets" / asset["relDir"] / filename).resolve()
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File missing on disk")

    file_size = file_path.stat().st_size
    media_type = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
    range_header = request.headers.get("range")

    if range_header and range_header.startswith("bytes="):
        start_s, end_s = range_header.removeprefix("bytes=").split("-", 1)
        start = int(start_s) if start_s else 0
        end = int(end_s) if end_s else file_size - 1
        end = min(end, file_size - 1)
        chunk_len = max(0, end - start + 1)
        with file_path.open("rb") as f:
            f.seek(start)
            data = f.read(chunk_len)
        return Response(
            content=data,
            status_code=206,
            media_type=media_type,
            headers={
                "Content-Range": f"bytes {start}-{end}/{file_size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(chunk_len),
            },
        )

    return FileResponse(str(file_path), media_type=media_type, headers={"Accept-Ranges": "bytes"})


@app.get("/api/v1/assets/{asset_id}/export/ue5")
async def export_asset_ue5(asset_id: str) -> Response:
    asset = db.get_asset(asset_id)
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")

    manifest = {
        "generator": "Kun AI Studio v3 BFF · UE5 Exporter",
        "assetId": asset["id"],
        "title": asset["title"],
        "kind": asset["kind"],
        "coordinateSystem": "Z-Up Left-Handed (Scale 100x = 1cm)",
        "recommendedImporter": (
            "XV3DGS / Luma / PostShot UE5 Plugin (.ply)"
            if asset["kind"] == "3dgs"
            else "UE5.4+ Interchange glTF/GLB Importer"
        ),
        "metrics": asset["metrics"],
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("ue5_manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False))
        for rel in (asset.get("rawRel"), asset.get("previewRel")):
            if rel:
                p = settings.data_dir / "assets" / asset["relDir"] / rel
                if p.exists():
                    zf.write(p, arcname=p.name)

    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{asset_id}_ue5_bundle.zip"'},
    )


@app.post("/api/v1/auth/demo-token", dependencies=[Depends(require_owner)])
async def create_demo_token(body: DemoTokenBody) -> dict[str, Any]:
    token_id = f"demo-{int(time.time())}-{secrets.token_hex(2)}"
    token = f"kun_demo_{secrets.token_hex(6)}"
    rec = db.create_demo_token(token_id, token, body.label, body.max_quota)
    base = settings.public_base_url.rstrip("/")
    return {
        "id": rec["id"],
        "label": rec["label"],
        "url": f"{base}/?demo_token={token}",
        "expiresAt": rec["expiresAt"],
        "remainingQuota": rec["remainingQuota"],
        "maxQuota": rec["maxQuota"],
    }


if settings.web_dist_dir.exists():
    app.mount("/", StaticFiles(directory=str(settings.web_dist_dir), html=True), name="web")
