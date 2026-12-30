# Kun AI Studio v3｜个人 AI Agent 工作台技术方案（开源底座 + 现有视觉体系融合）

> **核心策略**：底座全部复用 GitHub 成熟开源项目（Dify + LiteLLM + Ollama + ComfyUI + Brush/gsplat + SenseVoice/Edge-TTS），前端 100% 沿用现有 `apps/web` 的 **Tactile Monochrome Editorial** 设计系统与 **Resource Guard 防爆门禁**，自研极薄但权威的 Windows 原生 FastAPI BFF 胶水层。
> **硬件与成本**：Windows + RTX 4070 Ti 12GB + 64GB RAM + 云端按量 API 兜底（月均约 ¥20–¥50）。

---

## 一、核心架构红线（解决原开源拼装方案的 7 大暗坑）

1. **GPU 统一收口防 OOM**：Dify 严禁直连本地 ComfyUI/gsplat；所有触碰本地 4070 Ti 显存的调用统一走 FastAPI BFF `/api/v1/internal/dispatch/*`，经过 `ResourceGuard` + 全局 `GpuLock`（按需自动调用 Ollama `keep_alive=0` 与 ComfyUI `/free` 强清显存）。
2. **异步作业票据 + SSE 15s 心跳**：Dify 仅做意图路由与 Prompt 扩写，提交媒体/3D/3DGS 任务后毫秒级返回 `task_id`；进度由 BFF 经 `/ws/live` 持续推送；对话 SSE 每 15 秒发送 `: heartbeat\n\n` 防止 Cloudflare Tunnel 100s 超时（524）。
3. **混合部署拓扑**：硬件传感器（`pynvml` + `psutil` + `LibreHardwareMonitor`）、FastAPI BFF、Ollama、ComfyUI、3DGS Worker **原生运行在 Windows 宿主机**直通 CUDA 与外部进程雷达；无 GPU 依赖的 **Dify + LiteLLM Proxy** 运行在 WSL2 Docker（通过 `.wslconfig` 限制内存 10–12 GB，保护 64GB 系统内存的 Offload 空间）。
4. **资产归档与 3DGS 双格式策略**：3DGS 流水线封装 `ffmpeg 抽帧 → COLMAP/glomap 位姿 → Brush/gsplat 训练 → 双格式输出`（Web 预览用 `.ksplat`/`.splat`，UE5 导出用完整 `.ply` + `ue5_manifest.json`），支持 HTTP `Range` 分片流式拉取。
5. **双身份安全鉴权**：Dify 与 LiteLLM 仅绑定 `127.0.0.1`；外部通过 Tailscale Serve（HTTPS，自用 Owner）或 Cloudflare Tunnel（HTTPS，面试演示 Portfolio Demo Token 限额只读）经 BFF 接入。
6. **PWA HTTPS 兼容**：通过 Tailscale Serve / Cloudflare Tunnel 提供 HTTPS 上下文，满足手机 PWA 安装与 `getUserMedia` 麦克风录音要求（兼容 Chrome `webm/opus` 与 iOS Safari `mp4`）。
7. **前端平滑演进**：保留现有 Vite 6 + React 19 + Tailwind CSS v4 + ECharts 架构与 Tactile Monochrome Editorial 令牌，不重写 Next.js，增量补齐 3D (GLB) / 3DGS 查看器、语音录入、路由面板与手机底部导航。

---

## 二、仓库结构

- `apps/web/`：Kun AI Studio Web + PWA 前端（含 `MockServerClient` 高保真仿真与 `LiveServerClient` 真实 BFF 对接）
- `apps/server/`：Windows 原生 FastAPI BFF（硬件采集、Resource Guard、GPU 互斥锁、Dify/Ollama/ComfyUI/3DGS/Voice 适配器、SQLite WAL 双库、资产 Range 分发与 UE5 导出）
- `infra/docker/`：LiteLLM Proxy 配置、Docker Compose 与 `.wslconfig.example`
- `infra/comfyui-workflows/`：标准 ComfyUI API 工作流 JSON 模板（生图、Hunyuan3D 等）
