# Kun AI Studio

> **把家用游戏主机（Windows + 64 GB 内存 + RTX 4070 Ti 12 GB 显存），打造成一台「绝不爆显存」的个人 AI 私有云台。**

Kun AI Studio 是一套面向消费级单卡主机的个人 AI 后台控制台与硬件护航方案：通过全维度硬件传感器监控（GPU / CPU / DDR5 内存条温度与占用）+ **事前性能风险硬拦截门禁（Resource Guard）** + 标准化前后端/模型接口，让本地生文、生图、生视频像使用云端产品一样安全、克制、可控。

---

## 当前进度（2026-12-22）

- **Phase 1 — Web 端云端平台与防爆仿真引擎**：✅ **已完成并通过构建与浏览器端实测**
- **Phase 2 — Windows 真机遥测与服务端防爆门禁后端**：⏳ **接口契约已就绪，待启动**
- **Phase 3 — 局域网 / 云端中继安全网关与 OpenAI `/v1` 接入**：⏳ **规划就绪**
- **Phase 4 — 按需接入真实本地模型（Ollama / ComfyUI）**：⏳ **接口已预留**

详细任务清单与验收项见 [docs/PROGRESS.md](docs/PROGRESS.md)。

---

## 核心特性（Phase 1 已落地）

1. **Quiet Luxury AI 设计语言**
   - 融合 ChatGPT 的极简留白、Google AI Studio 的双栏参数预检与 Antigravity 的黑白单色高对比主操作。
   - 支持深色（默认炭黑层次）与浅色一键切换；全站数据采用 `tabular-nums` 等宽防抖动排版。
2. **全维度硬件监控大屏（Dashboard）**
   - 实时监测 RTX 4070 Ti 12GB（四段式显存占比：桌面 / 外部进程 / AI 驻留 / 任务预估；核心温度 / 热点 / 功耗 / 风扇）、64GB DDR5 内存（含 DIMM SPD 温度与无传感器降级态）、CPU 封装温度、NVMe 模型盘状态。
   - ECharts 实时双曲线（带 GPU 熔断红线与显存安全红线）+ NVML 进程级显存雷达。
3. **事前性能风险硬门禁（Resource Guard）**
   - 在任务提交前实时计算：`当前已用 + 外部进程（如 3A 游戏）+ 新任务峰值 > 安全红线` 时，执行按钮直接置灰拦截，并在原地提供**「一键卸载空闲模型释放显存」**或**「切换安全串行排队」**。
   - 支持 GPU / CPU / 内存滞回高温熔断、游戏防打扰模式、全局紧急停止（Kill Switch）以及内置「压测演练」工具。
4. **12GB 显存 + 64GB 内存专属模型目录**
   - 预置 13 款最新开源模型资源档案：Qwen3-14B / 8B / 30B-A3B (MoE)、Gemma 4 12B Vision、DeepSeek-R1-Distill-14B、Z-Image-Turbo、HiDream-O1、FLUX.1 [schnell] Quant、Qwen-Image-Edit、LTX-2.x、Wan 2.2 5B / 14B (I2V)、Whisper Large-v3-Turbo。
5. **前后端与模型引擎双层解耦接口**
   - 前端抽象 `IAiServerClient`，内置高保真 1s 仿真引擎（`MockServerClient`），Phase 2 可零改 UI 无缝切换为真实 Windows FastAPI + WebSocket 后端。

---

## 仓库目录结构

```text
AiStudio/
├── README.md                              # 项目总览与快速启动
├── docs/
│   ├── PROGRESS.md                        # 当前开发进度与待办清单
│   ├── HISTORY.md                         # 项目演进历史与架构决策记录（ADR）
│   ├── PLAN_V2_SINGLE_HOST.md             # 当前主方案：单机 4070 Ti + 64G 个人 AI 后台方案
│   ├── PLAN_V1_MULTI_NODE_ARCHIVE.md      # 历史归档：早期三机家庭集群建设方案与分析
│   └── PORTFOLIO_ONE_PAGER.html           # 单页作品集交互展示页（含排版与截图批注模式）
└── apps/
    └── web/                               # Phase 1 Web 端云端平台（React + TS + Vite + Tailwind + ECharts）
```

---

## 快速启动（Web 端云端平台）

环境要求：Node.js `>= 20.18`

```bash
cd apps/web
npm install
npm run dev
```

打开浏览器访问 `http://localhost:5173/` 即可体验：
- 进入 **AI 工作台 → AI 生图**：体验当前已驻留 `Qwen3-14B (9.2G)` 时触发**爆显存硬拦截**，并点击卡片内按钮**一键卸载释放显存**后转绿执行。
- 点击右上角 **「压测演练」**：一键模拟开启 3A 游戏（外部占 6.2G 显存）、GPU 升温至 86°C 熔断、或运行 Wan 2.2 14B 触发 64G 内存 Offload。
