# Kun AI Studio｜开发进度追踪（Progress）

**最后更新**：2026-12-22  
**当前阶段**：Phase 1 已完成交付，准备进入 Phase 2（Windows 真机采集与防爆门禁后端）

---

## 总体里程碑总览

| 阶段 | 目标 | 状态 | 完成度 |
|---|---|---|---|
| **Phase 1** | Web 端云端平台 + 高保真硬件与防爆仿真引擎 + 契约层 | ✅ 已完成 | 100% |
| **Phase 2** | Windows 真机传感器采集（NVML + psutil + LHM）+ 服务端门禁 | ⏳ 待启动 | 0% |
| **Phase 3** | 局域网 / 云端中继安全网关 + 标准 OpenAI `/v1` 接口 | ⏳ 待启动 | 0% |
| **Phase 4** | 按需对接真实本地模型引擎（Ollama / ComfyUI）与峰值校准 | ⏳ 待启动 | 0% |

---

## Phase 1：Web 端云端平台（✅ 已完成）

### 已完成交付项
- [x] **设计语言调研与落地**：吸收 ChatGPT / Google Gemini / AI Studio / Antigravity 设计语言，完成深/浅双主题 CSS 变量令牌（`apps/web/src/index.css`）。
- [x] **协议与接口契约层**：完成 `protocol.ts`、`client.ts`（`IAiServerClient`）与 `liveServer.ts`（Phase 2 REST/WS 接口清单）。
- [x] **Resource Guard 确定性防爆门禁引擎**（`apps/web/src/services/guardEngine.ts`）：
  - 四段式显存预测（桌面 + 外部进程 + 驻留模型 + 本次新增）vs 安全红线检查
  - 64 GB 系统内存与磁盘余量防爆检查
  - GPU / CPU / 内存条滞回高温熔断逻辑
  - 独占 GPU 互斥锁（严格拦截 / 安全串行排队双模式）
  - 一键解围建议生成（卸载空闲模型、切换轻量模型、关闭防打扰等）
- [x] **1 秒级高保真仿真引擎**（`apps/web/src/services/mockServer.ts`）：模拟热力学温升、风扇曲线、流式吐字、生图/生视频进度、SVG 成品预览与 5 套一键压测演练场景。
- [x] **6 大功能页面全部落地**：
  - [x] `DashboardPage`：4 传感器主卡 + ECharts 双实时曲线 + NVML 进程级显存雷达
  - [x] `WorkbenchPage`：ChatGPT/AI Studio 双栏工作台（生文/生图/生视频 + 事前显存预检条）
  - [x] `ModelsPage`：13 款 12G+64G 推荐模型目录与显存槽位加载/卸载管理
  - [x] `TasksPage`：运行队列、风险拦截审计记录与成品画廊
  - [x] `GuardPage`：显存/内存/温度红线滑块、游戏模式、DDR4 无传感器预览与压测实验室
  - [x] `SettingsPage`：局域网/云端中继接入配置、API Key 管理、OpenAI SDK 示例与后端契约表
- [x] **作品集单页方案产出**：`docs/PORTFOLIO_ONE_PAGER.html`（含成稿视图与 MasterGo/Figma 排版截图批注视图）。

### 已通过验收验证
- [x] `tsc -b && vite build` 生产构建零报错通过（Vite 6.3.5 适配本机 Node v20.18.0）。
- [x] 浏览器 `1440×900` 全页面巡检：零 Console 错误、零布局溢出、ECharts 曲线动态刷新正常。
- [x] 端到端防爆门禁实测：驻留 `Qwen3-14B (9.2G)` 时切至 `AI 生图` 成功触发红灯硬拦截 → 点击「卸载 Qwen3-14B」后显存降至 `1.2G` → 门禁转绿并恢复可执行状态。
- [x] 细节打磨：修复右侧窄面板内一键卸载按钮图标换行间距，优化 RAM 右轴刻度为 `0G/16G/32G/48G/64G` 等距分布。
- [x] **视觉质感 v2 全面重构（Tactile Monochrome Editorial）**：升级为浅灰白画布（`#F4F5F6`）+ 纯白浮雕卡片 + 3D 黑曜石光泽圆标/方标 + 顶部居中胶囊导航；概览页落地「黑白三段堆叠柱状图 + 2×2 黑曜石圆标 KPI 卡」1+4 布局，模型库落地 4 列居中黑曜石方标卡片 + 表格双视图，任务记录落地分段计数胶囊 + 发丝线表格；已通过构建与 `1440×900` 浏览器全页实测。

---

## Phase 2：Windows 真机采集与防爆后端（下一步待办）

- [ ] 初始化 `apps/server`（Python FastAPI + SQLite WAL 双库 `core.db` / `metrics.db`）。
- [ ] 实现混合硬件采集器：
  - `pynvml`：GPU 核心/热点温度、显存、功耗、风扇及 Windows 外部占显存进程列表。
  - `psutil`：CPU 负载、64GB 物理内存、Commit 提交内存与磁盘余量。
  - `LibreHardwareMonitor`（管理员权限桥接）：CPU 封装温度、DDR5 SPD 内存条温度（支持无传感器自动降级）。
- [ ] 实现 `WS /ws/live`（1s 实时推流 + 5s 落库 + 7 天明细清理）与 `/api/v1/guard/*` 服务端权威门禁。
- [ ] 前端 `LiveServerClient` 对接联调，从仿真模式一键切换为真实主机数据。

---

## Phase 3 & Phase 4（后续规划）

- [ ] **Phase 3**：账号登录鉴权、API Key 拦截校验、OpenAI `/v1/chat/completions` 网关、（可选）云端反向中继服务（Cloud Relay）实现无公网 IP 外网访问。
- [ ] **Phase 4**：按 `BaseModelAdapter` 接口依次接入本机 Ollama（`keep_alive=0` 强卸）与 ComfyUI（`/free` 强清显存），开启实测峰值显存/内存自动校准闭环。
