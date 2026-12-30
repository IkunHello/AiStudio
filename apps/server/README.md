# Kun AI Studio v3 — Windows Native FastAPI BFF (`apps/server`)

极薄但权威的宿主机胶水层，原生运行在 **Windows 11 + RTX 4070 Ti 12GB + 64GB RAM** 上，统一收口所有 GPU 敏感调用与硬件传感。

## 快速启动（Windows 宿主机）

```powershell
cd apps/server
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
pip install nvidia-ml-py edge-tts  # 可选：NVIDIA 显存/温度采集与 CPU 语音合成

copy .env.example .env
# 编辑 .env 填入 KUN_DIFY_API_KEY / KUN_OWNER_TOKEN / KUN_INTERNAL_SECRET
uvicorn main:app --host 0.0.0.0 --port 8420
```

> 当 `apps/web/dist` 已构建时，FastAPI 会自动同源托管整个前端与 PWA，外部仅需通过 **Tailscale Serve (`tailscale serve --https=443 8420`)** 或 **Cloudflare Tunnel (`cloudflared tunnel --url http://127.0.0.1:8420`)** 暴露这一个端口即可。

## 运行测试

```bash
.venv/bin/pytest -v tests/test_api.py
```
