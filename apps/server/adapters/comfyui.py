import asyncio
import json
import random
import uuid
from pathlib import Path
from typing import Any, Awaitable, Callable

import httpx
import websockets

from core.config import settings

WORKFLOW_DIR = Path(__file__).resolve().parent.parent.parent.parent / "infra" / "comfyui-workflows"
ProgressCallback = Callable[[int, str], Awaitable[None]]


def render_workflow_template(template_name: str, replacements: dict[str, Any]) -> dict[str, Any]:
    path = WORKFLOW_DIR / template_name
    raw = path.read_text(encoding="utf-8")
    for key, value in replacements.items():
        token = f'"{{{{{key}}}}}"'
        if isinstance(value, (int, float)):
            raw = raw.replace(token, str(value))
        else:
            raw = raw.replace(token, json.dumps(str(value), ensure_ascii=False))
    data = json.loads(raw)
    data.pop("_meta", None)
    return data


async def is_comfyui_reachable() -> bool:
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.get(f"{settings.comfyui_base_url.rstrip('/')}/system_stats")
            return resp.status_code == 200
    except Exception:
        return False


async def submit_comfyui_prompt(workflow: dict[str, Any], client_id: str) -> str:
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            f"{settings.comfyui_base_url.rstrip('/')}/prompt",
            json={"prompt": workflow, "client_id": client_id},
        )
        resp.raise_for_status()
        return resp.json().get("prompt_id", f"comfy-{random.randint(1000, 9999)}")


def extract_comfyui_output_entries(history_entry: dict[str, Any]) -> list[dict[str, str]]:
    """Extracts generated filenames across images, gifs/videos, and 3D mesh nodes."""
    found: list[dict[str, str]] = []
    outputs = history_entry.get("outputs") or {}
    for _node_id, node_out in outputs.items():
        if not isinstance(node_out, dict):
            continue
        for key in ("images", "gifs", "videos", "meshes", "models", "files"):
            items = node_out.get(key)
            if not isinstance(items, list):
                continue
            for item in items:
                if isinstance(item, dict) and item.get("filename"):
                    found.append(
                        {
                            "filename": str(item["filename"]),
                            "subfolder": str(item.get("subfolder", "")),
                            "type": str(item.get("type", "output")),
                        }
                    )
    return found


async def execute_comfyui_workflow(
    template_name: str,
    replacements: dict[str, Any],
    output_dir: Path,
    on_progress: ProgressCallback,
) -> dict[str, Any] | None:
    """
    Full real-machine ComfyUI execution loop:
      1. Renders API JSON template with prompt/resolution/steps/seed
      2. Connects to ComfyUI /ws for live KSampler/node step progress
      3. Submits /prompt and waits until execution finishes
      4. Reads /history/{prompt_id} and downloads real PNG/MP4/GLB via /view into output_dir
      5. Calls /free in finally to immediately reclaim 4070 Ti VRAM
    Returns None if local ComfyUI is not running so caller can gracefully fall back.
    """
    if not await is_comfyui_reachable():
        return None

    output_dir.mkdir(parents=True, exist_ok=True)
    workflow = render_workflow_template(template_name, replacements)
    client_id = f"kun-bff-{uuid.uuid4().hex[:8]}"
    base_http = settings.comfyui_base_url.rstrip("/")
    ws_url = f"{base_http.replace('http://', 'ws://').replace('https://', 'wss://')}/ws?client_id={client_id}"

    try:
        await on_progress(15, "连接本地 ComfyUI 并提交工作流...")
        async with websockets.connect(ws_url, max_size=16 * 1024 * 1024) as ws:
            prompt_id = await submit_comfyui_prompt(workflow, client_id)
            await on_progress(22, f"ComfyUI 队列已受理 ({prompt_id[:8]})，加载权重中...")

            while True:
                raw_msg = await asyncio.wait_for(ws.recv(), timeout=600.0)
                if isinstance(raw_msg, bytes):
                    # Binary latent preview frames — skip for now
                    continue
                msg = json.loads(raw_msg)
                mtype = msg.get("type")
                mdata = msg.get("data") or {}

                if mtype == "progress":
                    val = int(mdata.get("value", 0))
                    mx = max(1, int(mdata.get("max", 1)))
                    pct = 24 + int((val / mx) * 64)
                    await on_progress(pct, f"ComfyUI 采样推演中 ({val}/{mx} 步)...")
                elif mtype == "executing":
                    if mdata.get("prompt_id") == prompt_id and mdata.get("node") is None:
                        break
                    if mdata.get("node"):
                        await on_progress(28, f"ComfyUI 执行节点 #{mdata['node']}...")
                elif mtype == "execution_error" and mdata.get("prompt_id") == prompt_id:
                    raise RuntimeError(mdata.get("exception_message") or "ComfyUI execution error")

        await on_progress(92, "从 ComfyUI 拉取真实成品并归档资产库...")
        async with httpx.AsyncClient(timeout=60.0) as client:
            hist_resp = await client.get(f"{base_http}/history/{prompt_id}")
            hist_resp.raise_for_status()
            hist_data = hist_resp.json().get(prompt_id) or {}
            entries = extract_comfyui_output_entries(hist_data)

            downloaded: list[Path] = []
            for entry in entries:
                view_resp = await client.get(
                    f"{base_http}/view",
                    params={
                        "filename": entry["filename"],
                        "subfolder": entry["subfolder"],
                        "type": entry["type"],
                    },
                )
                if view_resp.status_code == 200:
                    dest = output_dir / Path(entry["filename"]).name
                    dest.write_bytes(view_resp.content)
                    downloaded.append(dest)

        if not downloaded:
            raise RuntimeError("ComfyUI 已完成执行，但未在 /history 中返回输出文件")

        primary = downloaded[0]
        return {
            "prompt_id": prompt_id,
            "primary_file": primary,
            "all_files": downloaded,
            "file_size_mb": round(primary.stat().st_size / (1024 * 1024), 2),
        }
    finally:
        await free_comfyui_vram()


async def free_comfyui_vram() -> bool:
    """Calls ComfyUI /free to flush cached models and release VRAM immediately."""
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                f"{settings.comfyui_base_url.rstrip('/')}/free",
                json={"unload_models": True, "free_memory": True},
            )
            return resp.status_code == 200
    except Exception:
        return False


async def interrupt_comfyui() -> bool:
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(f"{settings.comfyui_base_url.rstrip('/')}/interrupt")
            return resp.status_code == 200
    except Exception:
        return False


async def upload_image_to_comfyui(image_bytes: bytes, filename: str) -> str | None:
    """Uploads a reference image to local ComfyUI /upload/image for Hunyuan3D or Wan I2V."""
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{settings.comfyui_base_url.rstrip('/')}/upload/image",
                files={"image": (filename, image_bytes, "application/octet-stream")},
                data={"overwrite": "true"},
            )
            if resp.status_code == 200:
                return str(resp.json().get("name") or filename)
    except Exception:
        pass
    return None

