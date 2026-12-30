# Kun AI Studio (v3)

> **底座全用 GitHub 成熟开源项目（Dify + LiteLLM + Ollama + ComfyUI + Brush/gsplat + SenseVoice），把家里 Windows + RTX 4070 Ti 12GB + 64GB RAM 搭配云端按量 API 兜底，打造成一台「绝不爆显存、可手机远程控制、支持 3D/3DGS 资产直出 UE5」的个人 AI Agent 工作台。**

---

## 当前进度（2026-12-29）

- **Phase 1 & v3 Stage 1 — Web + PWA 前端（Tactile Monochrome Editorial 风格）**：✅ **已完成并通过构建与浏览器端实测**
  - 5 模态工作台（Agent 对话 SSE + 工作流步骤 + CPU 语音输入 / 生图 / 视频 / 3D GLB / 3DGS 重建）
  - 多模态资产库（内置 Three.js GLB PBR 预览器 + WebGL 3DGS 高斯预览器 + 一键导出给 UE5）
  - 混合算力路由控制条（智能混合 / 云端优先 / 纯本地隐私）与 Resource Guard 云端兜底解围建议
  - 手机端 PWA（`manifest.webmanifest` + `sw.js` + 移动端底部导航）与面试官只读 Demo Token 签发
- **v3 Stage 2 — Windows 原生 FastAPI BFF 胶水层 (`apps/server`) + Docker/ComfyUI 模板 (`infra/`)**：✅ **已完成并通过 4 项自动化 pytest 验收**
  - NVML + psutil + LHM 硬件采集与 `WS /ws/live` 1s 推流、双库 SQLite WAL（`core.db` / `metrics.db`）
  - 权威服务端 Resource Guard + 全局 GPU 互斥锁 + 自动强卸空闲 Ollama (`keep_alive=0`) + ComfyUI `/free`
  - Dify SSE 代理（内置 15s 心跳防 Cloudflare 524 超时）+ Dify 内部异步任务票据接口（防同步超时与绕过门禁）
  - HTTP `Range` 资产流式分发 + UE5 ZIP 打包导出 + 双身份鉴权（Owner / Portfolio Demo Token）
- **v3 Stage 3 — Windows 4070 Ti 主机实装联调**：⏳ 待在宿主机启动 Dify/LiteLLM/ComfyUI/Brush 并接入 Tailscale Serve / Cloudflare Tunnel

详细架构评审与落地清单见 [docs/PLAN_V3_WORKBENCH_OSS.md](docs/PLAN_V3_WORKBENCH_OSS.md) 与 [docs/PROGRESS.md](docs/PROGRESS.md)。

---

## 仓库目录结构

```text
AiStudio/
├── README.md
├── start-studio.bat                       # Windows 双击一键启动入口
├── docs/
│   ├── PLAN_V3_WORKBENCH_OSS.md           # 当前主方案：v3 开源底座融合架构与防坑设计
│   ├── PLAN_V2_SINGLE_HOST.md             # v2 单机硬件画像与防爆门禁方案
│   ├── PROGRESS.md                        # 当前开发进度追踪
│   ├── HISTORY.md                         # 项目演进历史与架构决策记录（ADR）
│   └── PORTFOLIO_ONE_PAGER.html           # 作品集单页交互展示
├── apps/
│   ├── web/                               # Vite 6 + React 19 + Tailwind v4 + ECharts + Three.js + PWA
│   └── server/                            # Windows 原生 FastAPI BFF + 权威门禁 + 适配器 + pytest
└── infra/
    ├── scripts/                           # Windows PowerShell 一键启动/停止脚本 (start/stop-studio.ps1)
    ├── docker/                            # LiteLLM Proxy Compose、路由配置与 .wslconfig.example
    └── comfyui-workflows/                 # ComfyUI API JSON 工作流模板（生图 / Hunyuan3D）
```

---

## 快速启动

### 0. Windows 11 一键启动（RTX 4070 Ti 主机推荐）
直接双击仓库根目录的 `start-studio.bat`，或在 PowerShell 中按需附加参数：
```powershell
# 基础一键启动（自动创建 .venv、安装依赖、构建前端并同源托管于 :8420）
.\infra\scripts\start-studio.ps1

# 联动启动 LiteLLM Docker + Tailscale HTTPS（供手机 PWA 远程访问与语音录入）
.\infra\scripts\start-studio.ps1 -WithDocker -WithTailscale

# 联动启动 ComfyUI (--lowvram) + Cloudflare Quick Tunnel（外网面试演示）
.\infra\scripts\start-studio.ps1 -ComfyUiDir "E:\ComfyUI_windows_portable" -WithTunnel

# 一键停止并触发 Emergency Stop 释放显存
.\infra\scripts\stop-studio.ps1 -StopDocker
```

### 1. 前端开发与构建（`apps/web`）
```bash
cd apps/web
npm install
npm run dev      # 本地开发
npm run build    # 生成 dist/，由 FastAPI BFF 自动同源托管
```

### 2. FastAPI BFF 后端与测试（`apps/server`）
```bash
cd apps/server
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt pytest
.venv/bin/pytest -v tests/test_api.py
.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8420
```
