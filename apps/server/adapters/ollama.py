import httpx

from core.config import settings


async def list_running_ollama_models() -> list[str]:
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(f"{settings.ollama_base_url.rstrip('/')}/api/ps")
            if resp.status_code == 200:
                data = resp.json()
                return [m.get("name", "") for m in data.get("models", []) if m.get("name")]
    except Exception:
        pass
    return []


async def force_unload_ollama_model(model_name: str) -> bool:
    """Sends keep_alive=0 to immediately evict model weights from 12GB VRAM."""
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                f"{settings.ollama_base_url.rstrip('/')}/api/generate",
                json={"model": model_name, "keep_alive": 0, "prompt": ""},
            )
            return resp.status_code == 200
    except Exception:
        return False


async def evict_all_idle_ollama_models() -> int:
    running = await list_running_ollama_models()
    evicted = 0
    for name in running:
        if await force_unload_ollama_model(name):
            evicted += 1
    return evicted
