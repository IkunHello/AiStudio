import asyncio
import json
from typing import AsyncIterator

import httpx

from core.config import settings


async def stream_dify_chat(
    prompt: str,
    route_mode: str = "auto-hybrid",
    model_id: str = "deepseek-chat-cloud",
    user_id: str = "kun-owner",
) -> AsyncIterator[str]:
    """
    Proxies Dify Chatflow / Workflow SSE streaming with 15-second keepalive heartbeats
    so Cloudflare Tunnel (100s read timeout) never drops long reasoning responses.
    Falls back gracefully to a diagnostic message when Dify is not yet started.
    """
    if not settings.dify_api_key:
        fallback = (
            f"[BFF 已连通 · Dify API Key 未配置] 收到请求（路由模式 `{route_mode}`，模型 `{model_id}`）："
            f"「{prompt[:60]}」。请在 `apps/server/.env` 中配置 `KUN_DIFY_API_KEY` 以接通真实 Dify 工作流。"
        )
        for chunk in [fallback[i : i + 18] for i in range(0, len(fallback), 18)]:
            yield f"data: {json.dumps({'delta': chunk}, ensure_ascii=False)}\n\n"
            await asyncio.sleep(0.03)
        yield "data: [DONE]\n\n"
        return

    url = f"{settings.dify_base_url.rstrip('/')}/chat-messages"
    payload = {
        "inputs": {"route_mode": route_mode, "preferred_model": model_id},
        "query": prompt,
        "response_mode": "streaming",
        "user": user_id,
    }
    headers = {
        "Authorization": f"Bearer {settings.dify_api_key}",
        "Content-Type": "application/json",
    }

    queue: asyncio.Queue[str | None] = asyncio.Queue()

    async def reader() -> None:
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=10.0)) as client:
                async with client.stream("POST", url, json=payload, headers=headers) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if not raw:
                            continue
                        try:
                            evt = json.loads(raw)
                        except json.JSONDecodeError:
                            continue
                        answer = evt.get("answer")
                        if answer:
                            await queue.put(f"data: {json.dumps({'delta': answer}, ensure_ascii=False)}\n\n")
        except Exception as exc:
            await queue.put(
                f"data: {json.dumps({'delta': f'\\n[Dify 上游连接失败: {exc}]'}, ensure_ascii=False)}\n\n"
            )
        finally:
            await queue.put(None)

    task = asyncio.create_task(reader())
    try:
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), timeout=15.0)
            except asyncio.TimeoutError:
                # SSE comment heartbeat prevents Cloudflare 524 timeout
                yield ": heartbeat\n\n"
                continue
            if item is None:
                break
            yield item
        yield "data: [DONE]\n\n"
    finally:
        if not task.done():
            task.cancel()
