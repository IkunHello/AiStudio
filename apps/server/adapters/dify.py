import asyncio
import json
from typing import Any, AsyncIterator, Callable

import httpx

from core.config import settings
from core.models_catalog import find_model, resolve_ollama_tag


async def _stream_openai_compat(
    base_url: str,
    api_key: str,
    model_name: str,
    messages: list[dict[str, str]],
) -> AsyncIterator[str]:
    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {"model": model_name, "messages": messages, "stream": True}

    async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=4.0)) as client:
        async with client.stream("POST", url, json=payload, headers=headers) as resp:
            resp.raise_for_status()
            async for line in resp.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if not raw or raw == "[DONE]":
                    continue
                try:
                    evt = json.loads(raw)
                    delta = evt.get("choices", [{}])[0].get("delta", {}).get("content")
                    if delta:
                        yield str(delta)
                except Exception:
                    continue


async def _stream_ollama_direct(model_id: str, messages: list[dict[str, str]]) -> AsyncIterator[str]:
    tag = resolve_ollama_tag(model_id)
    url = f"{settings.ollama_base_url.rstrip('/')}/api/chat"
    payload = {"model": tag, "messages": messages, "stream": True, "keep_alive": "3m"}

    async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=3.0)) as client:
        async with client.stream("POST", url, json=payload) as resp:
            resp.raise_for_status()
            async for line in resp.aiter_lines():
                if not line.strip():
                    continue
                try:
                    evt = json.loads(line)
                    content = evt.get("message", {}).get("content")
                    if content:
                        yield str(content)
                except Exception:
                    continue


async def stream_dify_chat(
    prompt: str,
    route_mode: str = "auto-hybrid",
    model_id: str = "deepseek-chat-cloud",
    user_id: str = "kun-owner",
    history: list[dict[str, str]] | None = None,
    on_complete: Callable[[str], None] | None = None,
) -> AsyncIterator[str]:
    """
    3-Tier Streaming Chat Router with 15-second SSE keepalive heartbeats (Cloudflare 524 safe):
      Tier 1: Dify Workflow (/chat-messages) when KUN_DIFY_API_KEY is configured
      Tier 2: Local Ollama (/api/chat) directly for local models, or LiteLLM Proxy (:4000) / Direct Cloud API
      Tier 3: Clear diagnostic guide if no upstream LLM service is running yet
    """
    messages = list(history or [])
    if not messages or messages[-1].get("content") != prompt:
        messages.append({"role": "user", "content": prompt})

    queue: asyncio.Queue[str | None] = asyncio.Queue()
    accumulated: list[str] = []
    model_meta = find_model(model_id)
    is_local = bool(model_meta and model_meta.get("computeSource") == "local-4070ti")

    async def producer() -> None:
        try:
            # Tier 1: Dify Workflow if configured
            if settings.dify_api_key:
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
                async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=6.0)) as client:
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
                                accumulated.append(answer)
                                await queue.put(f"data: {json.dumps({'delta': answer}, ensure_ascii=False)}\n\n")
                return

            # Tier 2A: Direct Local Ollama when local model selected
            if is_local:
                try:
                    async for delta in _stream_ollama_direct(model_id, messages):
                        accumulated.append(delta)
                        await queue.put(f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n")
                    return
                except Exception:
                    pass

            # Tier 2B: LiteLLM Proxy (127.0.0.1:4000)
            litellm_model = (model_meta or {}).get("litellmModel") or "cloud-default"
            try:
                async for delta in _stream_openai_compat(
                    settings.litellm_base_url,
                    settings.litellm_api_key,
                    str(litellm_model),
                    messages,
                ):
                    accumulated.append(delta)
                    await queue.put(f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n")
                return
            except Exception:
                pass

            # Tier 2C: Direct Cloud API (e.g. DeepSeek) when configured without LiteLLM/Dify
            if settings.cloud_llm_api_key:
                try:
                    async for delta in _stream_openai_compat(
                        settings.cloud_llm_base_url,
                        settings.cloud_llm_api_key,
                        settings.cloud_llm_model,
                        messages,
                    ):
                        accumulated.append(delta)
                        await queue.put(f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n")
                    return
                except Exception:
                    pass

            # Tier 2D: Final try local Ollama even if cloud model was picked
            if not is_local:
                try:
                    async for delta in _stream_ollama_direct("qwen3-14b-q4", messages):
                        accumulated.append(delta)
                        await queue.put(f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n")
                    return
                except Exception:
                    pass

            # Tier 3: Helpful zero-crash diagnostic reply
            fallback = (
                f"FastAPI BFF 已连通（路由模式 `{route_mode}`，目标 `{model_id}`），但本机暂未检测到运行中的 Dify / LiteLLM / Ollama 服务。\n\n"
                "只需满足以下**任意一项**即可立即开启真实对话：\n"
                "1. 启动本机 **Ollama** 并 `ollama pull qwen3:14b`；\n"
                "2. 在 `apps/server/.env` 填入 `KUN_CLOUD_LLM_API_KEY`（如 DeepSeek Key）直连云端；\n"
                "3. 启动 `infra/docker` 的 **LiteLLM Proxy** 或填入 `KUN_DIFY_API_KEY` 接入 Dify 工作流。"
            )
            accumulated.append(fallback)
            for chunk in [fallback[i : i + 24] for i in range(0, len(fallback), 24)]:
                await queue.put(f"data: {json.dumps({'delta': chunk}, ensure_ascii=False)}\n\n")
                await asyncio.sleep(0.02)
        except Exception as exc:
            err_msg = f"\n[上游推理连接异常: {exc}]"
            accumulated.append(err_msg)
            await queue.put(f"data: {json.dumps({'delta': err_msg}, ensure_ascii=False)}\n\n")
        finally:
            await queue.put(None)

    task = asyncio.create_task(producer())
    try:
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), timeout=15.0)
            except asyncio.TimeoutError:
                yield ": heartbeat\n\n"
                continue
            if item is None:
                break
            yield item
        if on_complete and accumulated:
            on_complete("".join(accumulated))
        yield "data: [DONE]\n\n"
    finally:
        if not task.done():
            task.cancel()


async def openai_chat_passthrough(payload: dict[str, Any]) -> Any:
    """Forwards OpenAI /v1/chat/completions to LiteLLM Proxy or Direct Cloud API or Ollama."""
    model_req = str(payload.get("model") or "cloud-default")
    messages = payload.get("messages") or []

    # Try LiteLLM first, then direct cloud API, then local Ollama
    targets: list[tuple[str, str, str]] = [
        (settings.litellm_base_url, settings.litellm_api_key, model_req),
    ]
    if settings.cloud_llm_api_key:
        targets.append((settings.cloud_llm_base_url, settings.cloud_llm_api_key, settings.cloud_llm_model))

    for base_url, api_key, target_model in targets:
        try:
            headers = {"Content-Type": "application/json"}
            if api_key:
                headers["Authorization"] = f"Bearer {api_key}"
            req_body = {**payload, "model": target_model, "stream": False}
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(f"{base_url.rstrip('/')}/chat/completions", json=req_body, headers=headers)
                if resp.status_code == 200:
                    return resp.json()
        except Exception:
            continue

    # Try Ollama OpenAI-compatible endpoint (:11434/v1/chat/completions)
    try:
        tag = resolve_ollama_tag(model_req)
        req_body = {**payload, "model": tag, "stream": False}
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(f"{settings.ollama_base_url.rstrip('/')}/v1/chat/completions", json=req_body)
            if resp.status_code == 200:
                return resp.json()
    except Exception:
        pass

    return {
        "id": "chatcmpl-kun-offline",
        "object": "chat.completion",
        "model": model_req,
        "choices": [
            {
                "index": 0,
                "message": {
                    "role": "assistant",
                    "content": "Kun AI Studio /v1 网关已通过 Resource Guard 校验，但本机尚未启动 LiteLLM / Ollama 或配置 KUN_CLOUD_LLM_API_KEY。",
                },
                "finish_reason": "stop",
            }
        ],
    }
