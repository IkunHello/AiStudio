import json
import random
from pathlib import Path
from typing import Any

import httpx

from core.config import settings

WORKFLOW_DIR = Path(__file__).resolve().parent.parent.parent.parent / "infra" / "comfyui-workflows"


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


async def submit_comfyui_prompt(workflow: dict[str, Any], client_id: str) -> str:
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{settings.comfyui_base_url.rstrip('/')}/prompt",
            json={"prompt": workflow, "client_id": client_id},
        )
        resp.raise_for_status()
        return resp.json().get("prompt_id", f"comfy-{random.randint(1000, 9999)}")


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
