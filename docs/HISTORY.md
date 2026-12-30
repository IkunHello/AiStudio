# Kun AI Studio｜项目演进历史与架构决策记录（History & ADR）

本文档记录 Kun AI Studio 从最初规划稿到当前可运行 Web 端云台的关键演进节点与设计取舍，方便回顾上下文及对外阐述项目思路。

---

## 时间线总览

### 2026-12-17｜v1.0 初始构想：三机家庭 AI 工作站集群
- **背景**：提出「家庭 AI 工作站建设方案 v1.0」，计划用一台主机 A（Windows, RTX 4070 Ti 12GB, 64GB RAM）协调两台笔记本 B（RTX 3060 6GB）与 C（MacBook Air M1 16GB），统一通过网页管理三台设备并自动调度任务。
- **归档文档**：见 [PLAN_V1_MULTI_NODE_ARCHIVE.md](PLAN_V1_MULTI_NODE_ARCHIVE.md)。

### 2026-12-22（阶段一）｜ADR-01：模型部署后置，先做接口与平台
- **决策**：暂不陷入 Ollama / ComfyUI / Whisper / MLX 的本地环境与权重排错，优先沉淀前后端、节点通信与执行器插件（`BaseExecutor` SPI）标准接口，前期用 Mock 模拟器跑通全流程。
- **收益**：大幅降低前期耦合度，确保平台架构与交互体验先行收敛。

### 2026-12-22（阶段二）｜ADR-02：从三机分布式集群收敛为单机个人 AI 后台服务器（v2.0）
- **背景与重新聚焦**：
  - 家庭日常主力算力高度集中在 Windows 主机（**64 GB 内存 + RTX 4070 Ti 12 GB 显存**）。
  - 相比维护复杂的跨机分布式节点网络，更核心的刚需是：**把这台高配 Windows 主机变成稳定的个人 AI 后台服务器**，实时看清 CPU/内存/显卡温度与占用，并在有爆显存或过热风险时**坚决阻止执行**。
- **关键技术洞察**：
  1. **硬件短板与王牌**：12 GB 显存扣除桌面仅剩 ~10.5 GB（严防并发 OOM）；但 **64 GB 系统内存是巨大优势**，可通过 MoE 分层卸载流畅运行 30B 对话（如 Qwen3-30B-A3B）并通过 CPU Offload 跑通 ComfyUI 旗舰生图/生视频模型（如 Wan 2.2 14B）。
  2. **Windows 传感器痛点**：普通 `psutil` 无法读取 Windows CPU 温度与内存温度，需结合 `pynvml` + `LibreHardwareMonitor`（读取 CPU 封装及 DDR5 SPD 温度传感器，无传感器自动降级）。
  3. **核心创新**：设计 4 层 **Pre-Flight Resource Guard（事前防爆硬门禁）**，结合逻辑预留账本、NVML 外部游戏进程识别与温度滞回保护，把「事后 CUDA 报错」前置为「事前拦截 + 一键解围」。
- **主方案文档**：见 [PLAN_V2_SINGLE_HOST.md](PLAN_V2_SINGLE_HOST.md)。

### 2026-12-22（阶段三）｜ADR-03：开发顺序调整为「Web 端云端平台先行」
- **决策**：优先落地完整可交互的 Web 端云端控制台（Phase 1），内置 1 秒级高保真仿真引擎，让产品形态、视觉水准与防爆门禁体验先达到可演示、可验收状态，再开发 Phase 2 Windows 本地后台。
- **视觉与体验标杆**：调研并融合 ChatGPT（极简留白与高可读文字）、Google Gemini / AI Studio（深炭灰层次与双栏参数预检）、Antigravity（高对比黑白单色主操作与冷静边界），确立 **Quiet Luxury AI** 设计规范。
- **工程兼容性调整**：因本机 Node 为 `v20.18.0`，将脚手架默认 Vite 8（依赖 Node 20.19+ rolldown binding）平滑切换为稳定版 Vite 6.3.5，确保构建与热更新 100% 稳定。

### 2026-12-22（阶段四）｜Phase 1 交付验证与作品集单页提炼
- 完成 `apps/web` 全套 6 大页面开发、生产构建校验与浏览器 `1440×900` 端到端实测（验证爆显存红灯拦截 → 一键卸载模型释放 9.2GB 显存 → 门禁转绿全链路）。
- 提炼出一页式作品集全案展示页 [PORTFOLIO_ONE_PAGER.html](PORTFOLIO_ONE_PAGER.html)，将底层硬件护航与交互体验浓缩为 3 步故事板（感知 → 拦截 → 自愈），并附带排版与截图批注视图。

### 2026-12-22（阶段五）｜UI 视觉质感 v2 全面重构（Tactile Monochrome Editorial）
- **升级方向**：对标高定单色触感极简风格，从传统深色侧边栏后台全面升级为**浅灰白画布（`#F4F5F6`）+ 纯白浮雕圆角卡片 + 3D 黑曜石微光泽圆标/方标 + 顶部居中胶囊导航**。
- **核心改版**：概览页采用「左侧黑白三段圆角堆叠柱状图 + 右侧 2×2 黑曜石圆标 KPI 卡」的 1+4 构图；模型库采用 4 列居中黑曜石首字母方标卡片并支持网格/列表切换；任务记录与 NVML 显存雷达采用极细发丝线表格与内凹分段计数胶囊；同时保留深色黑曜石模式一键切换与完整防爆门禁能力。

### 2026-12-29（阶段六）｜ADR-04：融合 GitHub 成熟开源底座（v3 架构评审、3D/3DGS 资产库与 Windows FastAPI BFF 落地）
- **背景与评审结论**：
  - 引入「开源底座拼装」思路（Dify 编排 + LiteLLM 统一网关 + Ollama + ComfyUI + Brush/gsplat + SenseVoice/Edge-TTS），把自研精力聚焦在最具作品集展示价值的统一前端与极薄 BFF 胶水层。
  - 评审识别并修补了 **7 个工程暗坑**：
    1. **前端零推倒**：保留现有 Vite 6 + React 19 + Tailwind v4 与 Tactile Monochrome Editorial 视觉体系，不重写 Next.js，通过标准 `manifest.webmanifest` + `sw.js` + 移动端底栏实现 PWA；
    2. **GPU 统一收口**：禁止 Dify 直连本地 ComfyUI/gsplat，所有触碰 4070 Ti 显存的回调必须经 FastAPI BFF `/api/v1/internal/dispatch/*`，由 BFF 统一执行 Resource Guard、自动强卸空闲 Ollama (`keep_alive=0`) 与全局 `GpuMutexManager` 互斥锁；
    3. **防超时断连**：Dify 媒体/3D/3DGS 任务改为异步票据模式（立即返回 `task_id`，进度走 `/ws/live`），对话 SSE 每 15s 注入心跳防 Cloudflare Tunnel 524；
    4. **混合部署防内存挤压**：GPU 引擎与传感器采集原生跑在 Windows 宿主机，Dify/LiteLLM 跑在 WSL2 Docker 并提供 `.wslconfig.example`（限制 12GB 内存保护 64GB Offload 空间）；
    5. **3DGS 完整管线与双格式**：封装 `ffmpeg → COLMAP/glomap → Brush/gsplat` 流水线，产出 Web 预览 `.splat/.ksplat` 与 UE5 导出 `.ply` + `ue5_manifest.json` ZIP 包，支持 HTTP `Range` 分片流式拉取；
    6. **公网演示防刷安全**：Dify/LiteLLM 仅监听 `127.0.0.1`，BFF 提供 Owner 与带过期时间/配额的只读 `Portfolio Demo Token` 双鉴权；
    7. **手机录音 HTTPS 兼容**：提供 Tailscale Serve HTTPS 与 Cloudflare Tunnel 一键拉起支持，录音自动适配 `webm/opus` 与 iOS `mp4`。
- **工程交付与验收**：
  - 完成 `apps/web` v3 升级（5 模态工作台、Three.js `GlbViewer`、WebGL `GaussianSplatViewer`、CPU 语音录入、`LiveServerClient` 热切换、Demo Token 签发），通过 `oxlint`（0 errors）、`tsc -b && vite build` 及 `1440×900` 浏览器全页面无报错实测；
  - 完成 `apps/server` Windows 原生 FastAPI BFF（SQLite WAL 双库、NVML/psutil 采集、权威门禁、5 大开源适配器），通过 `pytest` 4/4 全量验收；
  - 完成 `infra/docker/`、`infra/comfyui-workflows/` 以及 Windows 一键启停脚本（[start-studio.bat](../start-studio.bat)、[start-studio.ps1](../infra/scripts/start-studio.ps1)、[stop-studio.ps1](../infra/scripts/stop-studio.ps1)）。
- **主方案文档**：见 [PLAN_V3_WORKBENCH_OSS.md](PLAN_V3_WORKBENCH_OSS.md)。
