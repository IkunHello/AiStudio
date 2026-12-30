import httpx

from core.config import settings
from core.models_catalog import resolve_ollama_tag


async def list_running_ollama_models() -> list[str]:
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            resp = await client.get(f"{settings.ollama_base_url.rstrip('/')}/api/ps")
            if resp.status_code == 200:
                data = resp.json()
                return [m.get("name", "") for m in data.get("models", []) if m.get("name")]
    except Exception:
        pass
    return []


async def preload_ollama_model(model_id: str, keep_alive: str = "3m") -> bool:
    """Warms a local Ollama model into 4070 Ti VRAM using its real Ollama tag."""
    tag = resolve_ollama_tag(model_id)
    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                f"{settings.ollama_base_url.rstrip('/')}/api/generate",
                json={"model": tag, "keep_alive": keep_alive, "prompt": ""},
            )
            return resp.status_code == 200
    except Exception:
        return False


async def force_unload_ollama_model(model_id: str) -> bool:
    """Sends keep_alive=0 using the resolved Ollama tag to immediately evict model weights from VRAM."""
    tag = resolve_ollama_tag(model_id)
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                f"{settings.ollama_base_url.rstrip('/')}/api/generate",
                json={"model": tag, "keep_alive": 0, "prompt": ""},
            )
            return resp.status_code == 200
    except Exception:
        return False


async def evict_all_idle_ollama_models() -> int:
    running = await list_running_ollama_models()
    evicted = 0
    for name in running:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{settings.ollama_base_url.rstrip('/')}/api/generate",
                    json={"model": name, "keep_alive": 0, "prompt": ""},
                )
                if resp.status_code == 200:
                    evicted += 1
        except Exception:
            pass
    return evicted
