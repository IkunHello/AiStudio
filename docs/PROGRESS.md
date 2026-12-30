# Kun AI Studio｜开发进度追踪（Progress）

**最后更新**：2026-12-29  
**当前阶段**：v3 开源底座融合架构（Stage 1 前端 v3 + Stage 2 FastAPI BFF 后端 + Docker/ComfyUI 基础设施模板）已落地并完成自动化验证

---

## 总体里程碑总览

| 阶段 | 目标 | 状态 | 完成度 |
|---|---|---|---|
| **Phase 1** | Web 端云台（Tactile Monochrome Editorial 风格）+ 仿真引擎 + Resource Guard | ✅ 已完成 | 100% |
| **v3 Stage 1** | 前端融合 OSS 底座：5 模态工作台、Three.js GLB & 3DGS 资产库、语音输入、PWA、混合路由 | ✅ 已完成 | 100% |
| **v3 Stage 2** | Windows 原生 FastAPI BFF（NVML/psutil 采集、权威门禁、GPU 互斥锁、Dify SSE、Range 流式资产与 UE5 导出）+ Docker/LiteLLM 模板 | ✅ 已完成 | 100% |
| **v3 Stage 3** | 家里 4070 Ti 主机实装 Dify/LiteLLM/ComfyUI/Brush、Tailscale Serve & Cloudflare Tunnel 联调 | ⏳ 待在 Windows 主机部署 | 0% |

---

## 最新完成交付（2026-12-29）

- [x] **架构评审与 v3 定稿**：沉淀 [PLAN_V3_WORKBENCH_OSS.md](./PLAN_V3_WORKBENCH_OSS.md)，解决 GPU 绕过防爆门禁、Dify/Cloudflare 超时、WSL2 内存挤压、3DGS 大文件流式加载与公网面试演示安全 7 大暗坑。
- [x] **前端 v3 升级（保持 Tactile Monochrome Editorial 风格）**：
  - `WorkbenchPage`：扩展为 5 模态（Agent 对话 / 生图 / 视频 / 3D GLB / 3DGS 重建），接入 Dify 工作流步骤条、混合路由切换、云端兜底解围建议与 CPU 语音录入（`HoldToTalkButton`）。
  - `TasksPage`（资产库与任务中心）：落地 Three.js 实时 `GlbViewer` 与 WebGL `GaussianSplatViewer`（支持二进制 `.splat` 流式加载与演示高斯场）、沉浸式预览弹窗与一键导出 UE5 清单/压缩包。
  - `AppShell` + PWA：新增 `manifest.webmanifest`、`sw.js` 与手机端底部导航栏；`SettingsPage` 支持热切换 `LiveServerClient` 与签发面试官只读 `Portfolio Demo Token`。
- [x] **FastAPI BFF 后端 (`apps/server`)**：实现双库 SQLite WAL（`core.db`/`metrics.db`）、全局 `GpuMutexManager`、服务端权威 `ResourceGuard`、Dify SSE 15s 心跳代理、Ollama `keep_alive=0` 强卸、HTTP `Range` 资产流式分发、UE5 ZIP 打包导出与双身份鉴权。
- [x] **真机联调闭环补齐（4 大关键链路）**：
  - ComfyUI 真实 WebSocket 步进进度监听 + `/history` & `/view` 真实成品下载归档（支持生图 / Wan 视频 / Hunyuan3D GLB）；
  - 3DGS 手机实拍视频流式上传接口（`POST /api/v1/tasks/upload-video` + 前端联调）与二进制 `.ply → .splat` Web 压缩转换器；
  - CPU 零显存语音转写（`ffmpeg` 归一化 + `sherpa-onnx` SenseVoice / `faster-whisper` INT8 双引擎回退）；
  - `LibreHardwareMonitor` HTTP JSON 桥接解析器（CPU 封装温度/功耗/主频、DDR5 DIMM SPD 温度与 NVMe 温度，带退避熔断）。
- [x] **基础设施模板与 Windows 一键启动脚本 (`infra/` + 根目录)**：提供 `docker-compose.yml`（LiteLLM Proxy）、`litellm_config.yaml`、`wslconfig.example`、ComfyUI API 工作流 JSON 模板（生图 / 视频 / Hunyuan3D），以及双击可用的 `start-studio.bat`、`infra/scripts/start-studio.ps1` 与 `infra/scripts/stop-studio.ps1`。
