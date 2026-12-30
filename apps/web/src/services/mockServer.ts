import { INITIAL_MODELS } from '../data/models';
import type {
  AssetRecord,
  ChatMessage,
  DemoTokenRecord,
  GpuProcess,
  GuardCheckRequest,
  GuardCheckResult,
  GuardPolicy,
  HardwareSnapshot,
  ModelProfile,
  ProceduralAssetPreset,
  RoutingState,
  ServerConnectionConfig,
  SimScenarioId,
  TaskRecord,
  TelemetryPoint,
} from '../types/protocol';
import type {
  IAiServerClient,
  StateListener,
  StudioStateSnapshot,
  SubmitTaskInput,
} from './client';
import { estimateTaskCost, evaluateGuardCheck } from './guardEngine';

function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeArtworkSvg(
  title: string,
  prompt: string,
  kind: 'image' | 'video' | 'glb' | '3dgs'
): string {
  const palette =
    kind === 'video'
      ? ['#111317', '#232730', '#3b4252', '#9ca3af']
      : kind === 'glb'
        ? ['#16181d', '#2b2f38', '#444a57', '#d1d5db']
        : kind === '3dgs'
          ? ['#0d0f13', '#1f232c', '#373e4c', '#e5e7eb']
          : ['#14161a', '#262932', '#3d4350', '#cbd5e1'];
  const badge =
    kind === 'video'
      ? 'VIDEO RENDER · COMFYUI WAN'
      : kind === 'glb'
        ? '3D MESH (GLB) · HUNYUAN3D'
        : kind === '3dgs'
          ? '3D GAUSSIAN SPLAT · BRUSH'
          : 'IMAGE RENDER · COMFYUI';
  const safePrompt = prompt.slice(0, 44).replace(/[<>&"]/g, '');
  const safeTitle = title.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette[0]}"/>
        <stop offset="55%" stop-color="${palette[1]}"/>
        <stop offset="100%" stop-color="${palette[2]}"/>
      </linearGradient>
      <radialGradient id="orb" cx="72%" cy="28%" r="48%">
        <stop offset="0%" stop-color="${palette[3]}" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="${palette[3]}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="800" height="500" fill="url(#bg)"/>
    <rect width="800" height="500" fill="url(#orb)"/>
    <g opacity="0.12" stroke="#ffffff" stroke-width="1">
      <line x1="0" y1="125" x2="800" y2="125"/>
      <line x1="0" y1="250" x2="800" y2="250"/>
      <line x1="0" y1="375" x2="800" y2="375"/>
      <line x1="200" y1="0" x2="200" y2="500"/>
      <line x1="400" y1="0" x2="400" y2="500"/>
      <line x1="600" y1="0" x2="600" y2="500"/>
    </g>
    <circle cx="575" cy="175" r="88" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    <circle cx="575" cy="175" r="136" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="1"/>
    <rect x="44" y="346" width="712" height="110" rx="16" fill="rgba(12,13,16,0.72)" stroke="rgba(255,255,255,0.14)"/>
    <text x="68" y="384" fill="#d1d5db" font-family="JetBrains Mono, monospace" font-size="13" font-weight="600" letter-spacing="1.2">${badge}</text>
    <text x="68" y="414" fill="#f8fafc" font-family="Inter, sans-serif" font-size="22" font-weight="600">${safeTitle}</text>
    <text x="68" y="440" fill="#9ca3af" font-family="Inter, sans-serif" font-size="14">${safePrompt || 'Generated on Kun AI Studio'}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEFAULT_POLICY: GuardPolicy = {
  vramSafetyMarginGb: 1.0,
  ramSafetyMarginGb: 6.0,
  diskMinFreeGb: 20,
  gpuTempTripC: 83,
  gpuTempRecoverC: 75,
  cpuTempTripC: 90,
  cpuTempRecoverC: 80,
  ramTempTripC: 60,
  ramTempRecoverC: 52,
  conflictMode: 'strict-block',
  gameMode: false,
  allowExclusiveConcurrency: false,
  simulateDdr4NoSensor: false,
  autoEvictIdleOllama: true,
  allowCloudFallback: true,
};

const DEFAULT_ROUTING: RoutingState = {
  mode: 'auto-hybrid',
  heavyMediaCloudFallback: true,
  todayCloudCostCny: 0.42,
  monthlyBudgetCny: 35.0,
  difyConnected: true,
  litellmConnected: true,
  comfyuiQueueLen: 0,
};

const DEFAULT_CONNECTION: ServerConnectionConfig = {
  mode: 'simulation',
  lanEndpoint: 'http://127.0.0.1:8420',
  cloudRelayUrl: 'https://studio.kun-ai.example.com',
  tailscaleUrl: 'https://win-4070ti.tail9a2f.ts.net',
  cloudflareTunnelUrl: 'https://demo.kun-ai.studio',
  difyEndpoint: 'http://127.0.0.1:8080/v1',
  litellmEndpoint: 'http://127.0.0.1:4000/v1',
  hostToken: 'kun_host_4070ti_••••••••8f2a',
  apiKeys: [
    {
      id: 'key-1',
      name: 'Open WebUI / 手机 PWA',
      prefix: 'sk-kun-9a4e...72c1',
      createdAt: '2026-12-18',
      lastUsed: '2 分钟前',
      scope: 'inference-only',
    },
    {
      id: 'key-2',
      name: 'Dify Internal Dispatch Hook',
      prefix: 'sk-kun-dify...a910',
      createdAt: '2026-12-26',
      lastUsed: '刚刚',
      scope: 'full',
    },
  ],
  demoTokens: [
    {
      id: 'demo-1',
      label: '作品集面试官只读演示',
      url: 'https://demo.kun-ai.studio/?demo_token=kun_demo_9f2a4c',
      expiresAt: '2027-01-15',
      remainingQuota: 18,
      maxQuota: 20,
    },
  ],
};

function isCloudModel(m: ModelProfile): boolean {
  return m.computeSource === 'cloud-api' || m.computeSource === 'cloud-comfyui';
}

export class MockServerClient implements IAiServerClient {
  private listeners = new Set<StateListener>();
  private timer: number | null = null;

  private policy: GuardPolicy = { ...DEFAULT_POLICY };
  private routing: RoutingState = { ...DEFAULT_ROUTING };
  private connection: ServerConnectionConfig = {
    ...DEFAULT_CONNECTION,
    apiKeys: [...DEFAULT_CONNECTION.apiKeys],
    demoTokens: [...DEFAULT_CONNECTION.demoTokens],
  };
  private models: ModelProfile[] = INITIAL_MODELS.map((m) => ({ ...m }));
  private tasks: TaskRecord[] = [];
  private assets: AssetRecord[] = [];
  private chatMessages: ChatMessage[] = [];
  private history: TelemetryPoint[] = [];

  private simGpuTemp = 49.5;
  private simCpuTemp = 46.0;
  private simRamTemp = 38.6;
  private externalProcesses: GpuProcess[] = [
    { pid: 1842, name: 'dwm.exe (Windows 桌面合成)', vramGb: 0.72, source: 'system' },
    { pid: 9412, name: 'chrome.exe (浏览器硬件加速)', vramGb: 0.48, source: 'external' },
  ];
  private thermalTripped = false;
  private thermalReasons: string[] = [];
  private forcedOverheatUntil = 0;

  private hardware: HardwareSnapshot;

  constructor() {
    const now = Date.now();

    // Seed rich multimodal portfolio assets (Image, Video, GLB 3D, 3DGS)
    this.assets = [
      {
        id: 'asset-glb-console',
        taskId: 'task-seed-3d',
        kind: 'glb',
        title: '黑曜石工业音频控制台 · PBR GLB',
        prompt: 'Dieter Rams inspired obsidian & brushed aluminum tactile audio studio console, PBR material',
        modelName: 'Hunyuan3D 2.0 (ComfyUI)',
        computeSource: 'local-4070ti',
        thumbnailUrl: makeArtworkSvg(
          '黑曜石工业音频控制台',
          'Hunyuan3D 2.0 · PBR GLB · Ready for UE5',
          'glb'
        ),
        proceduralPreset: 'audio-console',
        ue5ExportReady: true,
        metrics: {
          fileSizeMb: 18.4,
          polyCount: 42680,
          peakVramGb: 9.8,
        },
        createdAt: now - 1000 * 60 * 32,
      },
      {
        id: 'asset-3dgs-courtyard',
        taskId: 'task-seed-3dgs',
        kind: '3dgs',
        title: '极简建筑中庭实拍 · 3D 高斯重建',
        prompt: 'iPhone 16 Pro 环绕拍摄 118 帧 → COLMAP/glomap → Brush WGPU 训练',
        modelName: 'Brush 3DGS Pipeline',
        computeSource: 'local-4070ti',
        thumbnailUrl: makeArtworkSvg(
          '极简建筑中庭 · 3DGS',
          '118 frames · .ksplat (16.8MB) + UE5 .ply',
          '3dgs'
        ),
        proceduralPreset: 'courtyard-splat',
        ue5ExportReady: true,
        metrics: {
          fileSizeMb: 16.8,
          splatCount: 284500,
          peakVramGb: 8.6,
        },
        createdAt: now - 1000 * 60 * 54,
      },
      {
        id: 'asset-glb-sculpture',
        kind: 'glb',
        title: '流线雕塑桌灯概念模型 · GLB',
        prompt: 'Sculptural monochrome alabaster and matte obsidian architectural desk lamp',
        modelName: 'Hunyuan3D Pro (Cloud)',
        computeSource: 'cloud-comfyui',
        thumbnailUrl: makeArtworkSvg(
          '流线雕塑桌灯概念模型',
          'RunningHub Cloud 4090 · 0 Local VRAM',
          'glb'
        ),
        proceduralPreset: 'studio-lamp',
        ue5ExportReady: true,
        metrics: {
          fileSizeMb: 14.2,
          polyCount: 38400,
          peakVramGb: 0,
          costCny: 0.35,
        },
        createdAt: now - 1000 * 60 * 95,
      },
      {
        id: 'asset-3dgs-desk',
        kind: '3dgs',
        title: '个人桌面工作站实景扫描 · 3DGS',
        prompt: '手机环拍 96 帧桌面空间，导出压缩 .ksplat 供移动端秒开',
        modelName: 'Brush 3DGS Pipeline',
        computeSource: 'local-4070ti',
        thumbnailUrl: makeArtworkSvg(
          '个人桌面工作站 · 3DGS',
          '96 frames · 192K Gaussians · Mobile Ready',
          '3dgs'
        ),
        proceduralPreset: 'desk-setup-splat',
        ue5ExportReady: true,
        metrics: {
          fileSizeMb: 12.1,
          splatCount: 192400,
          peakVramGb: 8.2,
        },
        createdAt: now - 1000 * 60 * 140,
      },
      {
        id: 'asset-img-gallery',
        taskId: 'task-seed-1',
        kind: 'image',
        title: '极简建筑光影概念图',
        prompt: 'Minimalist concrete gallery interior with soft morning sunbeams, architectural photography, 8k',
        modelName: 'Z-Image-Turbo',
        computeSource: 'local-4070ti',
        thumbnailUrl: makeArtworkSvg(
          '极简建筑光影概念图',
          'Minimalist concrete gallery interior with soft morning sunbeams',
          'image'
        ),
        previewUrl: makeArtworkSvg(
          '极简建筑光影概念图',
          'Minimalist concrete gallery interior with soft morning sunbeams',
          'image'
        ),
        ue5ExportReady: false,
        metrics: {
          fileSizeMb: 2.4,
          resolution: '1024×1024',
          peakVramGb: 8.1,
        },
        createdAt: now - 1000 * 60 * 18,
      },
    ];

    this.tasks = [
      {
        id: 'task-seed-3d',
        title: 'Hunyuan3D · 黑曜石工业音频控制台 GLB',
        category: '3d',
        modelId: 'hunyuan3d-v2',
        modelName: 'Hunyuan3D 2.0 (ComfyUI)',
        computeSource: 'local-4070ti',
        prompt: 'Dieter Rams inspired obsidian & brushed aluminum tactile audio studio console',
        status: 'completed',
        progressPct: 100,
        stepLabel: 'GLB 已归档资产库（支持 UE5 导出）',
        createdAt: now - 1000 * 60 * 33,
        startedAt: now - 1000 * 60 * 33,
        completedAt: now - 1000 * 60 * 32,
        estimatedVramGb: 9.7,
        estimatedRamGb: 15.5,
        peakVramGb: 9.8,
        peakRamGb: 16.0,
        speedMetric: '54 秒 / 资产',
        params: { octreeRes: 256, steps: 24 },
        artifact: {
          id: 'asset-glb-console',
          assetId: 'asset-glb-console',
          kind: 'glb',
          title: '黑曜石工业音频控制台 · PBR GLB',
          previewDataUrl: this.assets[0].thumbnailUrl,
          meta: { 格式: 'GLB', 面数: '42.6K', 峰值显存: '9.8 GB', 导出: 'UE5 Ready' },
          createdAt: now - 1000 * 60 * 32,
        },
      },
      {
        id: 'task-seed-1',
        title: '建筑概念光影渲染 · 1024×1024',
        category: 'image',
        modelId: 'z-image-turbo',
        modelName: 'Z-Image-Turbo',
        computeSource: 'local-4070ti',
        prompt: 'Minimalist concrete gallery interior with soft morning sunbeams, architectural photography, 8k',
        status: 'completed',
        progressPct: 100,
        stepLabel: '渲染完成并已释放显存',
        createdAt: now - 1000 * 60 * 18,
        startedAt: now - 1000 * 60 * 18,
        completedAt: now - 1000 * 60 * 17.8,
        estimatedVramGb: 7.8,
        estimatedRamGb: 7.5,
        peakVramGb: 8.1,
        peakRamGb: 7.8,
        speedMetric: '4.6 秒 / 张',
        params: { resolution: '1024x1024', steps: 8 },
        artifact: {
          id: 'asset-img-gallery',
          assetId: 'asset-img-gallery',
          kind: 'image',
          title: '极简建筑光影概念图',
          previewDataUrl: this.assets[4].thumbnailUrl,
          meta: { 分辨率: '1024×1024', 步数: 8, 峰值显存: '8.1 GB', 耗时: '4.6s' },
          createdAt: now - 1000 * 60 * 17.8,
        },
      },
      {
        id: 'task-seed-2',
        title: 'Wan 2.2 14B 并发拦截审计示例',
        category: 'video',
        modelId: 'wan22-14b-i2v',
        modelName: 'Wan 2.2 14B (I2V)',
        computeSource: 'local-4070ti',
        prompt: 'Slow cinematic drone pan over misty cedar forest at dawn, 540p 5s',
        status: 'blocked',
        progressPct: 0,
        stepLabel: '已被防爆门禁拦截（可一键切云端兜底）',
        createdAt: now - 1000 * 60 * 9,
        estimatedVramGb: 10.6,
        estimatedRamGb: 33.0,
        blockReason:
          '显存溢出风险：当前 Qwen3-14B 已驻留 9.2 GB，叠加后预计 21.0 GB > 安全上限 11.0 GB。',
        params: { durationSec: 5, resolution: '960x540' },
      },
    ];

    this.chatMessages = [
      {
        id: 'msg-welcome',
        role: 'assistant',
        modelName: 'DeepSeek-V3 (Cloud)',
        routeSource: 'cloud-api',
        createdAt: now - 1000 * 60 * 5,
        workflowSteps: [
          { id: 's1', label: 'Dify 意图识别与知识库检索', engine: 'Dify Workflow', status: 'done', durationMs: 112 },
          { id: 's2', label: 'LiteLLM 混合路由 → Cloud DeepSeek（0 本地显存）', engine: 'LiteLLM Proxy', status: 'done', durationMs: 84 },
        ],
        content:
          '你好，欢迎来到 **Kun AI Studio v3**（个人 AI Agent 工作台）。\n\n当前默认处于 **智能混合路由** 模式：\n- **日常对话与 Agent 编排**优先经 Dify + LiteLLM 走云端 DeepSeek（零本地显存开销，保护 4070 Ti 留给生图/3D/3DGS）；\n- **隐私文档或离线测试**可随时切回本地 Ollama（Qwen3-14B / 30B MoE）；\n- 所有触碰本地显卡的 **ComfyUI / Hunyuan3D / Brush 3DGS** 任务均经过 FastAPI BFF 的 **Resource Guard 显存门禁与互斥锁**，并支持一键切云端兜底与导出给 UE5。',
        metrics: { ttftMs: 210, tokensPerSec: 64.2, vramUsedGb: 0, costCny: 0.003 },
      },
    ];

    this.hardware = this.buildHardwareSnapshot(now);
    this.seedHistory(now);
  }

  private seedHistory(now: number) {
    const pts: TelemetryPoint[] = [];
    for (let i = 45; i >= 0; i--) {
      const ts = now - i * 2000;
      const wave = Math.sin(i * 0.25);
      pts.push({
        time: formatTime(ts),
        timestamp: ts,
        gpuTemp: Number((48 + wave * 2.2 + Math.random() * 0.8).toFixed(1)),
        cpuTemp: Number((45 + Math.cos(i * 0.2) * 2.5 + Math.random() * 0.9).toFixed(1)),
        ramTemp: this.policy.simulateDdr4NoSensor
          ? null
          : Number((38.2 + wave * 0.6 + Math.random() * 0.3).toFixed(1)),
        vramUsedGb: Number((this.hardware.gpu.vramUsedGb + wave * 0.08).toFixed(2)),
        ramUsedGb: Number((this.hardware.memory.usedGb + wave * 0.25).toFixed(2)),
        gpuUtil: Math.round(12 + Math.abs(wave) * 8),
      });
    }
    this.history = pts;
  }

  start(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.tick(), 1000);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  getSnapshot(): StudioStateSnapshot {
    return {
      hardware: this.hardware,
      history: this.history,
      models: this.models,
      tasks: this.tasks,
      assets: this.assets,
      chatMessages: this.chatMessages,
      policy: this.policy,
      routing: this.routing,
      connection: this.connection,
    };
  }

  checkGuard(req: GuardCheckRequest): GuardCheckResult {
    return evaluateGuardCheck(req, this.hardware, this.policy, this.models);
  }

  updatePolicy(patch: Partial<GuardPolicy>): void {
    this.policy = { ...this.policy, ...patch };
    this.recomputeThermalTrip();
    this.hardware = this.buildHardwareSnapshot(Date.now());
    this.emit();
  }

  updateRouting(patch: Partial<RoutingState>): void {
    this.routing = { ...this.routing, ...patch };
    this.emit();
  }

  loadModel(modelId: string): { ok: boolean; reason?: string } {
    const model = this.models.find((m) => m.id === modelId);
    if (!model) return { ok: false, reason: '模型不存在' };
    if (model.loaded || isCloudModel(model)) return { ok: true };

    const guard = this.checkGuard({ actionType: 'load-model', modelId });
    if (!guard.allowed) {
      return { ok: false, reason: guard.blockers[0]?.detail || '存在性能风险，禁止加载' };
    }

    this.models = this.models.map((m) =>
      m.id === modelId ? { ...m, loaded: true, installed: true, lastUsedAt: Date.now() } : m
    );
    this.hardware = this.buildHardwareSnapshot(Date.now());
    this.emit();
    return { ok: true };
  }

  unloadModel(modelId: string): void {
    const target = this.models.find((m) => m.id === modelId);
    if (!target || isCloudModel(target)) return;

    const running = this.tasks.find((t) => t.status === 'running' && t.modelId === modelId);
    if (running) {
      this.cancelTask(running.id);
    }
    this.models = this.models.map((m) => (m.id === modelId ? { ...m, loaded: false } : m));
    this.hardware = this.buildHardwareSnapshot(Date.now());
    this.emit();
  }

  unloadAllIdleModels(): number {
    const runningIds = new Set(this.tasks.filter((t) => t.status === 'running').map((t) => t.modelId));
    let count = 0;
    this.models = this.models.map((m) => {
      if (m.loaded && !isCloudModel(m) && m.vramBaseGb > 0 && !runningIds.has(m.id)) {
        count++;
        return { ...m, loaded: false };
      }
      return m;
    });
    this.hardware = this.buildHardwareSnapshot(Date.now());
    this.emit();
    return count;
  }

  submitTask(input: SubmitTaskInput): { ok: boolean; task?: TaskRecord; guard: GuardCheckResult } {
    const model = this.models.find((m) => m.id === input.modelId);
    const now = Date.now();
    const id = `task-${now}-${Math.random().toString(36).slice(2, 6)}`;

    // Auto-evict idle Ollama LLM if policy enabled and submitting a heavy local ComfyUI/3DGS task
    if (
      model &&
      !isCloudModel(model) &&
      this.policy.autoEvictIdleOllama &&
      (input.category === 'image' ||
        input.category === 'video' ||
        input.category === '3d' ||
        input.category === '3dgs')
    ) {
      const preCheck = this.checkGuard({
        actionType: 'run-task',
        modelId: input.modelId,
        taskCategory: input.category,
        params: input.params,
      });
      if (!preCheck.allowed && preCheck.blockers.some((b) => b.code === 'VRAM_OVERFLOW')) {
        const runningIds = new Set(this.tasks.filter((t) => t.status === 'running').map((t) => t.modelId));
        let evicted = false;
        this.models = this.models.map((m) => {
          if (m.loaded && m.engine === 'ollama' && !runningIds.has(m.id)) {
            evicted = true;
            return { ...m, loaded: false };
          }
          return m;
        });
        if (evicted) {
          this.hardware = this.buildHardwareSnapshot(now);
        }
      }
    }

    const guard = this.checkGuard({
      actionType: 'run-task',
      modelId: input.modelId,
      taskCategory: input.category,
      params: input.params,
    });

    if (!guard.allowed || !model) {
      if (model) {
        const blockedTask: TaskRecord = {
          id,
          title: `${model.name} · ${input.prompt.slice(0, 22) || '任务请求'}`,
          category: input.category,
          modelId: model.id,
          modelName: model.name,
          computeSource: model.computeSource || 'local-4070ti',
          prompt: input.prompt,
          status: 'blocked',
          progressPct: 0,
          stepLabel: '已被防爆门禁拦截',
          createdAt: now,
          estimatedVramGb: guard.estimatedVramGb,
          estimatedRamGb: guard.estimatedRamGb,
          blockReason: guard.blockers.map((b) => `${b.title}：${b.detail}`).join(' | '),
          params: (input.params as Record<string, string | number>) || {},
        };
        this.tasks = [blockedTask, ...this.tasks].slice(0, 40);
        this.emit();
      }
      return { ok: false, guard };
    }

    const fullCost = estimateTaskCost(model, input.params);
    const source = model.computeSource || 'local-4070ti';

    if (input.category === 'text') {
      const userMsg: ChatMessage = {
        id: `u-${now}`,
        role: 'user',
        content: input.prompt,
        voiceInput: input.voiceInput,
        createdAt: now,
      };
      const assistantMsg: ChatMessage = {
        id: `a-${now}`,
        role: 'assistant',
        modelName: model.name,
        routeSource: source,
        content: '',
        createdAt: now + 1,
        streaming: true,
        workflowSteps: [
          {
            id: `ws-1-${now}`,
            label: input.voiceInput
              ? 'SenseVoice ONNX (CPU) 语音转写完成 → Dify 意图识别'
              : 'Dify Workflow 意图路由与上下文装配',
            engine: 'Dify SSE',
            status: 'done',
            durationMs: 125,
          },
          {
            id: `ws-2-${now}`,
            label:
              source === 'cloud-api'
                ? `LiteLLM 路由至 ${model.name}（零本地显存）`
                : `BFF Resource Guard 放行 → 本地 Ollama (${model.name})`,
            engine: source === 'cloud-api' ? 'LiteLLM Cloud' : 'Local 4070 Ti',
            status: 'running',
          },
        ],
      };
      this.chatMessages = [...this.chatMessages, userMsg, assistantMsg];
    }

    const titleMap: Record<string, string> = {
      text: `Agent 对话 · ${model.name}`,
      image: `AI 生图 · ${input.params?.resolution || '1024x1024'}`,
      video: `AI 视频 · ${input.params?.durationSec || 5}s`,
      '3d': `3D 生成 (GLB) · ${model.name}`,
      '3dgs': `3DGS 重建 · ${input.params?.videoFileName || '实拍视频.mp4'}`,
      audio: `语音处理 · ${model.name}`,
    };

    const task: TaskRecord = {
      id,
      title: titleMap[input.category] || model.name,
      category: input.category,
      modelId: model.id,
      modelName: model.name,
      computeSource: source,
      prompt: input.prompt,
      status: guard.willQueue ? 'queued' : 'running',
      progressPct: guard.willQueue ? 0 : 6,
      stepLabel: guard.willQueue
        ? '安全串行队列等待中（待显存释放）'
        : source === 'cloud-api' || source === 'cloud-comfyui'
          ? '已派发云端节点执行（本地 0 显存占用）...'
          : input.category === '3dgs'
            ? 'Stage 1/4: ffmpeg 抽帧与模糊帧剔除...'
            : 'BFF GPU 互斥锁已获取，初始化引擎...',
      createdAt: now,
      startedAt: guard.willQueue ? undefined : now,
      estimatedVramGb: fullCost.vramGb,
      estimatedRamGb: fullCost.ramGb,
      params: (input.params as Record<string, string | number>) || {},
    };

    if (!guard.willQueue && !isCloudModel(model)) {
      this.models = this.models.map((m) =>
        m.id === model.id ? { ...m, loaded: true, installed: true, lastUsedAt: now } : m
      );
    }

    this.tasks = [task, ...this.tasks].slice(0, 40);
    this.routing = {
      ...this.routing,
      comfyuiQueueLen: this.tasks.filter(
        (t) =>
          (t.status === 'running' || t.status === 'queued') &&
          (t.category === 'image' || t.category === 'video' || t.category === '3d')
      ).length,
    };
    this.hardware = this.buildHardwareSnapshot(now);
    this.emit();
    return { ok: true, task, guard };
  }

  cancelTask(taskId: string): void {
    this.tasks = this.tasks.map((t) =>
      t.id === taskId && (t.status === 'running' || t.status === 'queued')
        ? { ...t, status: 'cancelled', stepLabel: '用户手动中止，已释放资源锁', completedAt: Date.now() }
        : t
    );
    this.chatMessages = this.chatMessages.map((m) =>
      m.streaming ? { ...m, streaming: false, content: m.content + '\n\n*[已中止生成]*' } : m
    );
    this.hardware = this.buildHardwareSnapshot(Date.now());
    this.emit();
  }

  emergencyStop(): void {
    const now = Date.now();
    this.tasks = this.tasks.map((t) =>
      t.status === 'running' || t.status === 'queued'
        ? {
            ...t,
            status: 'cancelled',
            stepLabel: '紧急停止（Emergency Stop）触发，已强清资源',
            completedAt: now,
          }
        : t
    );
    this.models = this.models.map((m) => (isCloudModel(m) ? m : { ...m, loaded: false }));
    this.chatMessages = this.chatMessages.map((m) =>
      m.streaming
        ? { ...m, streaming: false, content: m.content + '\n\n*[触发紧急停止，已释放所有本地显存]*' }
        : m
    );
    this.routing = { ...this.routing, comfyuiQueueLen: 0 };
    this.hardware = this.buildHardwareSnapshot(now);
    this.emit();
  }

  clearChat(): void {
    this.chatMessages = [];
    this.emit();
  }

  async transcribeVoiceBlob(_blob?: Blob, fallbackText?: string): Promise<string> {
    await new Promise((r) => window.setTimeout(r, 420));
    return (
      fallbackText ||
      '帮我检查一下现在 4070 Ti 的显存和温度状态，如果显存宽裕的话，推荐一个最适合今天跑 Hunyuan3D 的方案。'
    );
  }

  async synthesizeSpeech(_text: string): Promise<string | null> {
    return null;
  }

  async uploadVideoFile(file: File): Promise<{ uploadId: string; filename: string; sizeMb: number }> {
    await new Promise((r) => window.setTimeout(r, 280));
    return {
      uploadId: `sim_vid_${Date.now()}`,
      filename: file.name,
      sizeMb: Number((file.size / (1024 * 1024)).toFixed(2)),
    };
  }

  async uploadReferenceImage(
    file: File
  ): Promise<{ uploadId: string; filename: string; comfyName: string; sizeMb: number }> {
    await new Promise((r) => window.setTimeout(r, 220));
    return {
      uploadId: `sim_img_${Date.now()}`,
      filename: file.name,
      comfyName: file.name,
      sizeMb: Number((file.size / (1024 * 1024)).toFixed(2)),
    };
  }

  exportAssetForUe5(assetId: string): { filename: string; content: string } | null {
    const asset = this.assets.find((a) => a.id === assetId);
    if (!asset) return null;

    const manifest = {
      generator: 'Kun AI Studio v3 · UE5 Asset Exporter',
      exportedAt: new Date().toISOString(),
      assetId: asset.id,
      title: asset.title,
      kind: asset.kind,
      sourceModel: asset.modelName,
      computeSource: asset.computeSource,
      ue5ImportConfig:
        asset.kind === '3dgs'
          ? {
              recommendedPlugin: 'XV3DGS / Luma AI / PostShot UE5 Plugin',
              fileFormat: 'Gaussian Splatting (.ply full SH3 + .ksplat web preview)',
              coordinateSystem: 'Z-Up Left-Handed (auto-converted from OpenCV Y-Down)',
              scaleFactor: 100.0,
              splatCount: asset.metrics.splatCount || 240000,
            }
          : {
              recommendedImporter: 'Unreal Engine 5.4+ Interchange glTF / GLB Pipeline',
              fileFormat: 'glTF Binary (.glb) with Embedded PBR Textures',
              coordinateSystem: 'Z-Up, 1 unit = 1 cm (Scale 100x)',
              naniteCompatible: true,
              polyCount: asset.metrics.polyCount || 40000,
            },
      metrics: asset.metrics,
    };

    return {
      filename: `${asset.id}_ue5_bundle.json`,
      content: JSON.stringify(manifest, null, 2),
    };
  }

  updateConnection(patch: Partial<ServerConnectionConfig>): void {
    this.connection = { ...this.connection, ...patch };
    this.hardware = this.buildHardwareSnapshot(Date.now());
    this.emit();
  }

  createApiKey(name: string, scope: 'full' | 'inference-only'): void {
    const rand1 = Math.random().toString(16).slice(2, 6);
    const rand2 = Math.random().toString(16).slice(2, 6);
    const newKey = {
      id: `key-${Date.now()}`,
      name: name.trim() || '新建客户端密钥',
      prefix: `sk-kun-${rand1}...${rand2}`,
      createdAt: new Date().toISOString().slice(0, 10),
      lastUsed: '尚未使用',
      scope,
    };
    this.connection = {
      ...this.connection,
      apiKeys: [newKey, ...this.connection.apiKeys],
    };
    this.emit();
  }

  revokeApiKey(id: string): void {
    this.connection = {
      ...this.connection,
      apiKeys: this.connection.apiKeys.filter((k) => k.id !== id),
    };
    this.emit();
  }

  createDemoToken(label: string, maxQuota: number): DemoTokenRecord {
    const slug = Math.random().toString(16).slice(2, 8);
    const exp = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10);
    const base = this.connection.cloudflareTunnelUrl.replace(/\/$/, '');
    const record: DemoTokenRecord = {
      id: `demo-${Date.now()}`,
      label: label.trim() || '面试演示只读链接',
      url: `${base}/?demo_token=kun_demo_${slug}`,
      expiresAt: exp,
      remainingQuota: maxQuota,
      maxQuota,
    };
    this.connection = {
      ...this.connection,
      demoTokens: [record, ...this.connection.demoTokens],
    };
    this.emit();
    return record;
  }

  revokeDemoToken(id: string): void {
    this.connection = {
      ...this.connection,
      demoTokens: this.connection.demoTokens.filter((d) => d.id !== id),
    };
    this.emit();
  }

  triggerScenario(scenario: SimScenarioId): void {
    const now = Date.now();
    if (scenario === 'idle-healthy') {
      this.forcedOverheatUntil = 0;
      this.thermalTripped = false;
      this.thermalReasons = [];
      this.simGpuTemp = 47.0;
      this.simCpuTemp = 44.0;
      this.simRamTemp = 37.5;
      this.policy = { ...this.policy, gameMode: false };
      this.externalProcesses = [
        { pid: 1842, name: 'dwm.exe (Windows 桌面合成)', vramGb: 0.72, source: 'system' },
        { pid: 9412, name: 'chrome.exe (浏览器硬件加速)', vramGb: 0.45, source: 'external' },
      ];
      this.tasks = this.tasks.map((t) =>
        t.status === 'running' || t.status === 'queued'
          ? { ...t, status: 'cancelled', stepLabel: '仿真重置已停止', completedAt: now }
          : t
      );
      this.models = this.models.map((m) => (isCloudModel(m) ? m : { ...m, loaded: false }));
    } else if (scenario === 'launch-aaa-game') {
      const hasGame = this.externalProcesses.some((p) => p.pid === 20488);
      if (!hasGame) {
        this.externalProcesses = [
          ...this.externalProcesses,
          { pid: 20488, name: 'b1-Win64-Shipping.exe (3A 游戏前台)', vramGb: 6.15, source: 'external' },
        ];
      }
      this.simGpuTemp = Math.max(this.simGpuTemp, 71.5);
      this.simCpuTemp = Math.max(this.simCpuTemp, 68.0);
    } else if (scenario === 'gpu-overheat') {
      this.forcedOverheatUntil = now + 18000;
      this.simGpuTemp = Math.max(this.policy.gpuTempTripC + 3.4, 86.4);
      this.simCpuTemp = 82.0;
      this.simRamTemp = 54.5;
      this.recomputeThermalTrip();
    } else if (scenario === 'run-heavy-llm') {
      this.models = this.models.map((m) =>
        isCloudModel(m) ? m : { ...m, loaded: m.id === 'qwen3-14b-q4' }
      );
      this.hardware = this.buildHardwareSnapshot(now);
      this.submitTask({
        category: 'text',
        modelId: 'qwen3-14b-q4',
        prompt: '帮我详细分析一套基于 RTX 4070 Ti 12GB + 64GB 内存的本地 AI 架构优化与量化选型方案。',
        params: { contextLength: 16384 },
      });
    } else if (scenario === 'run-video-offload') {
      this.externalProcesses = this.externalProcesses.filter((p) => p.pid !== 20488);
      this.models = this.models.map((m) => (isCloudModel(m) ? m : { ...m, loaded: false }));
      this.forcedOverheatUntil = 0;
      this.thermalTripped = false;
      this.thermalReasons = [];
      this.hardware = this.buildHardwareSnapshot(now);
      this.submitTask({
        category: 'video',
        modelId: 'wan22-14b-i2v',
        prompt: 'Cyberpunk Tokyo alleyway after rain, neon reflections on wet asphalt, slow tracking shot, 540p',
        params: { durationSec: 5, resolution: '960x540' },
      });
    }

    this.hardware = this.buildHardwareSnapshot(now);
    this.emit();
  }

  private recomputeThermalTrip(): void {
    const reasons: string[] = [];
    const gpuT = this.simGpuTemp;
    const cpuT = this.simCpuTemp;
    const ramT = this.policy.simulateDdr4NoSensor ? 0 : this.simRamTemp;

    if (!this.thermalTripped) {
      if (gpuT >= this.policy.gpuTempTripC) {
        reasons.push(`GPU 温度 ${gpuT.toFixed(1)}°C ≥ 熔断线 ${this.policy.gpuTempTripC}°C`);
      }
      if (cpuT >= this.policy.cpuTempTripC) {
        reasons.push(`CPU 温度 ${cpuT.toFixed(1)}°C ≥ 熔断线 ${this.policy.cpuTempTripC}°C`);
      }
      if (!this.policy.simulateDdr4NoSensor && ramT >= this.policy.ramTempTripC) {
        reasons.push(`内存温度 ${ramT.toFixed(1)}°C ≥ 熔断线 ${this.policy.ramTempTripC}°C`);
      }
      if (reasons.length > 0) {
        this.thermalTripped = true;
        this.thermalReasons = reasons;
      }
    } else {
      const gpuOk = gpuT <= this.policy.gpuTempRecoverC;
      const cpuOk = cpuT <= this.policy.cpuTempRecoverC;
      const ramOk = this.policy.simulateDdr4NoSensor || ramT <= this.policy.ramTempRecoverC;
      if (gpuOk && cpuOk && ramOk) {
        this.thermalTripped = false;
        this.thermalReasons = [];
      } else {
        if (!gpuOk) {
          reasons.push(`GPU 冷却中 ${gpuT.toFixed(1)}°C（需降至 ${this.policy.gpuTempRecoverC}°C）`);
        }
        if (!cpuOk) {
          reasons.push(`CPU 冷却中 ${cpuT.toFixed(1)}°C（需降至 ${this.policy.cpuTempRecoverC}°C）`);
        }
        if (!ramOk) {
          reasons.push(`内存冷却中 ${ramT.toFixed(1)}°C（需降至 ${this.policy.ramTempRecoverC}°C）`);
        }
        this.thermalReasons = reasons;
      }
    }
  }

  private tick(): void {
    const now = Date.now();
    const runningTasks = this.tasks.filter((t) => t.status === 'running');
    const localRunning = runningTasks.filter(
      (t) => t.computeSource !== 'cloud-api' && t.computeSource !== 'cloud-comfyui'
    );
    const hasLocalRunning = localRunning.length > 0;
    const hasGame = this.externalProcesses.some((p) => p.pid === 20488);

    let anyFinished = false;
    this.tasks = this.tasks.map((task) => {
      if (task.status !== 'running') return task;

      const isCloud = task.computeSource === 'cloud-api' || task.computeSource === 'cloud-comfyui';
      const stepInc =
        task.category === 'text'
          ? isCloud
            ? 20
            : 15
          : task.category === 'image'
            ? 18
            : task.category === '3d'
              ? isCloud
                ? 22
                : 12
              : task.category === '3dgs'
                ? 9
                : task.category === 'video'
                  ? isCloud
                    ? 16
                    : 7
                  : 24;

      const nextPct = Math.min(100, task.progressPct + stepInc + Math.floor(Math.random() * 4));

      if (task.category === 'text') {
        const sampleReply = isCloud
          ? `已通过 **Dify Workflow → LiteLLM Cloud** 路由至 \`${task.modelName}\`（本次消耗 **0.0 GB** 本地 4070 Ti 显存）：\n\n1. **混合算力协同**：日常问答与意图路由走云端按量 API（月均约 ¥20–¥50），将家里 4070 Ti 的 12GB 显存完整留给 **ComfyUI 生图 / Hunyuan3D / Brush 3DGS**；\n2. **防爆门禁统一收口**：所有 Dify 触发的本地重任务均回调 FastAPI BFF 内部调度口，先过显存/温度滞回门禁与 GPU 互斥锁，彻底规避 OOM；\n3. **资产归档与 UE5 直出**：生成的 GLB 网格与 3DGS `.concat(
              '`.ksplat`/`.ply`'
            )
            .concat(' 双格式产物自动入库，可随时在「资产库」3D 交互预览并一键导出给 UE5。')
          : `已在家里主机 **RTX 4070 Ti 12GB + 64GB RAM** 上通过本地 Ollama 运行 \`${task.modelName}\`（全离线隐私推理）：\n\n1. **显存安全账本**：当前桌面与外部进程占用已实时扣减，Resource Guard 确保本次推理严守安全红线；\n2. **自动显存释放**：若接下来切换到 ComfyUI 跑 Flux / Hunyuan3D / 3DGS，BFF 将自动发送 \`keep_alive=0\` 清空空闲驻留模型；\n3. **64G 内存 Offload**：重型模型（Qwen3-30B-A3B MoE、Wan 2.2 14B）可无缝借用 64GB 系统内存稳跑。`;

        const targetChars = Math.floor((nextPct / 100) * sampleReply.length);
        this.chatMessages = this.chatMessages.map((msg) =>
          msg.streaming
            ? {
                ...msg,
                content: sampleReply.slice(0, targetChars),
                streaming: nextPct < 100,
                workflowSteps: msg.workflowSteps?.map((ws) =>
                  nextPct >= 100 ? { ...ws, status: 'done', durationMs: ws.durationMs || 420 } : ws
                ),
                metrics:
                  nextPct >= 100
                    ? {
                        ttftMs: isCloud ? 185 + Math.floor(Math.random() * 60) : 250 + Math.floor(Math.random() * 90),
                        tokensPerSec: Number((isCloud ? 58 + Math.random() * 16 : 36 + Math.random() * 12).toFixed(1)),
                        vramUsedGb: isCloud ? 0 : task.estimatedVramGb,
                        costCny: isCloud ? 0.004 : 0,
                      }
                    : msg.metrics,
              }
            : msg
        );
      }

      if (nextPct >= 100) {
        anyFinished = true;
        const peakVram = isCloud ? 0 : Number((task.estimatedVramGb + 0.15).toFixed(2));
        const peakRam = isCloud ? 0 : Number((task.estimatedRamGb + 0.4).toFixed(2));
        const costAdded = isCloud
          ? task.category === 'video'
            ? 0.8
            : task.category === '3d'
              ? 0.35
              : 0.004
          : 0;

        if (costAdded > 0) {
          this.routing = {
            ...this.routing,
            todayCloudCostCny: Number((this.routing.todayCloudCostCny + costAdded).toFixed(3)),
          };
        }

        this.models = this.models.map((m) =>
          m.id === task.modelId
            ? {
                ...m,
                lastPeakVramGb: isCloud ? 0 : peakVram,
                lastPeakRamGb: isCloud ? 0 : peakRam,
                lastUsedAt: now,
                loaded: isCloud ? true : task.category === 'text',
              }
            : m
        );

        let artifact: TaskRecord['artifact'] = undefined;
        if (
          task.category === 'image' ||
          task.category === 'video' ||
          task.category === '3d' ||
          task.category === '3dgs'
        ) {
          const assetId = `asset-${now}`;
          const assetKind: AssetRecord['kind'] =
            task.category === '3d' ? 'glb' : task.category;
          const thumb = makeArtworkSvg(task.title, task.prompt, assetKind);
          const preset: ProceduralAssetPreset | undefined =
            assetKind === 'glb'
              ? Math.random() > 0.5
                ? 'architectural-sculpture'
                : 'audio-console'
              : assetKind === '3dgs'
                ? 'courtyard-splat'
                : undefined;

          const newAsset: AssetRecord = {
            id: assetId,
            taskId: task.id,
            kind: assetKind,
            title: task.prompt.slice(0, 24) || task.title,
            prompt: task.prompt,
            modelName: task.modelName,
            computeSource: task.computeSource || 'local-4070ti',
            thumbnailUrl: thumb,
            previewUrl: assetKind === 'image' || assetKind === 'video' ? thumb : undefined,
            proceduralPreset: preset,
            ue5ExportReady: assetKind === 'glb' || assetKind === '3dgs',
            metrics: {
              fileSizeMb:
                assetKind === 'glb'
                  ? 16.2
                  : assetKind === '3dgs'
                    ? 14.5
                    : assetKind === 'video'
                      ? 8.4
                      : 2.1,
              polyCount: assetKind === 'glb' ? 41200 : undefined,
              splatCount: assetKind === '3dgs' ? 236800 : undefined,
              peakVramGb: peakVram,
              costCny: costAdded || undefined,
              resolution:
                assetKind === 'image'
                  ? String(task.params.resolution || '1024×1024')
                  : assetKind === 'video'
                    ? '960×540'
                    : undefined,
            },
            createdAt: now,
          };

          this.assets = [newAsset, ...this.assets].slice(0, 30);

          artifact = {
            id: assetId,
            assetId,
            kind: assetKind,
            title: newAsset.title,
            previewDataUrl: thumb,
            meta: {
              来源: isCloud ? 'Cloud 兜底' : 'Local 4070 Ti',
              模型: task.modelName,
              峰值显存: `${peakVram} GB`,
              状态: assetKind === 'glb' || assetKind === '3dgs' ? '已入库 · UE5 Ready' : '已归档资产库',
            },
            createdAt: now,
          };
        }

        return {
          ...task,
          status: 'completed',
          progressPct: 100,
          stepLabel: isCloud
            ? '云端生成完成并已归档资产库'
            : task.category === 'text'
              ? '推理完成（Ollama 空闲 3 分钟自动释放显存）'
              : '生成完成、已归档资产库并自动释放显存',
          completedAt: now,
          peakVramGb: peakVram,
          peakRamGb: peakRam,
          speedMetric:
            task.category === 'text'
              ? isCloud
                ? '64.5 tok/s'
                : '41.8 tok/s'
              : task.category === '3d'
                ? isCloud
                  ? '24 秒 / GLB'
                  : '52 秒 / GLB'
                : task.category === '3dgs'
                  ? '4.6 分钟 · 236K splats'
                  : task.category === 'image'
                    ? '4.8 秒 / 张'
                    : '5s 片段已归档',
          artifact,
        };
      }

      const stepLabel =
        task.category === 'text'
          ? isCloud
            ? `Dify SSE 流式输出中 (${nextPct}%) · LiteLLM Cloud`
            : `本地 Ollama 流式生成中 (${nextPct}%) · 41.6 tok/s`
          : task.category === 'image'
            ? nextPct < 30
              ? 'ComfyUI 加载量化权重至 4070 Ti...'
              : nextPct < 85
                ? `ComfyUI 采样中 (${Math.max(1, Math.round((nextPct / 100) * 8))}/8 步)...`
                : 'VAE 解码并写入本地资产库...'
            : task.category === '3d'
              ? nextPct < 30
                ? isCloud
                  ? 'RunningHub 云端分配 4090 节点...'
                  : 'ComfyUI 加载 Hunyuan3D 2.0 (--lowvram)...'
                : nextPct < 75
                  ? `扩散生成 3D Octree 几何体 (${nextPct}%)...`
                  : '烘焙 PBR 贴图并导出标准 GLB...'
              : task.category === '3dgs'
                ? nextPct < 25
                  ? 'Stage 1/4: ffmpeg 抽帧与运动模糊过滤...'
                  : nextPct < 50
                    ? 'Stage 2/4: COLMAP / glomap 稀疏相机位姿估计...'
                    : nextPct < 85
                      ? `Stage 3/4: Brush WGPU 高斯训练迭代 (${Math.round((nextPct - 50) * 850)} steps)...`
                      : 'Stage 4/4: 导出 Web .ksplat 压缩版 + UE5 完整 .ply...'
                : nextPct < 25
                  ? '64GB 内存 CPU Offload 权重分配中...'
                  : nextPct < 85
                    ? `视频潜空间扩散中 (${nextPct}%)...`
                    : '合成 MP4 并释放显存...';

      return {
        ...task,
        progressPct: nextPct,
        stepLabel,
      };
    });

    if (anyFinished || !hasLocalRunning) {
      const stillRunningExclusive = this.tasks.some((t) => {
        if (t.status !== 'running') return false;
        const m = this.models.find((x) => x.id === t.modelId);
        return m?.exclusiveGpu && !isCloudModel(m);
      });
      if (!stillRunningExclusive && !this.thermalTripped && !this.policy.gameMode) {
        const queued = [...this.tasks].reverse().find((t) => t.status === 'queued');
        if (queued) {
          this.tasks = this.tasks.map((t) =>
            t.id === queued.id
              ? { ...t, status: 'running', progressPct: 5, startedAt: now, stepLabel: '队列轮转就绪，启动中...' }
              : t
          );
          this.models = this.models.map((m) =>
            m.id === queued.modelId && !isCloudModel(m) ? { ...m, loaded: true, lastUsedAt: now } : m
          );
        }
      }
    }

    this.routing = {
      ...this.routing,
      comfyuiQueueLen: this.tasks.filter(
        (t) =>
          (t.status === 'running' || t.status === 'queued') &&
          (t.category === 'image' || t.category === 'video' || t.category === '3d')
      ).length,
    };

    const targetGpuTemp =
      now < this.forcedOverheatUntil
        ? Math.max(this.policy.gpuTempTripC + 3.2, 86.2)
        : hasLocalRunning
          ? 72.5
          : hasGame
            ? 74.0
            : 46.5;

    const targetCpuTemp = hasLocalRunning ? 66.0 : hasGame ? 69.0 : 43.5;
    const targetRamTemp = hasLocalRunning
      ? localRunning.some((t) => t.estimatedRamGb > 15)
        ? 49.5
        : 43.0
      : 37.8;

    this.simGpuTemp += (targetGpuTemp - this.simGpuTemp) * 0.16 + (Math.random() - 0.5) * 0.7;
    this.simCpuTemp += (targetCpuTemp - this.simCpuTemp) * 0.15 + (Math.random() - 0.5) * 0.9;
    this.simRamTemp += (targetRamTemp - this.simRamTemp) * 0.12 + (Math.random() - 0.5) * 0.25;

    this.simGpuTemp = clamp(this.simGpuTemp, 34, 92);
    this.simCpuTemp = clamp(this.simCpuTemp, 32, 95);
    this.simRamTemp = clamp(this.simRamTemp, 30, 68);

    this.recomputeThermalTrip();

    this.hardware = this.buildHardwareSnapshot(now);
    const nextPoint: TelemetryPoint = {
      time: formatTime(now),
      timestamp: now,
      gpuTemp: Number(this.simGpuTemp.toFixed(1)),
      cpuTemp: Number(this.simCpuTemp.toFixed(1)),
      ramTemp: this.policy.simulateDdr4NoSensor ? null : Number(this.simRamTemp.toFixed(1)),
      vramUsedGb: this.hardware.gpu.vramUsedGb,
      ramUsedGb: this.hardware.memory.usedGb,
      gpuUtil: this.hardware.gpu.utilizationPct,
    };
    this.history = [...this.history.slice(-59), nextPoint];

    this.emit();
  }

  private buildHardwareSnapshot(now: number): HardwareSnapshot {
    const runningTasks = this.tasks.filter((t) => t.status === 'running');
    const localRunning = runningTasks.filter(
      (t) => t.computeSource !== 'cloud-api' && t.computeSource !== 'cloud-comfyui'
    );
    const runningExclusive = localRunning.find((t) => {
      const m = this.models.find((x) => x.id === t.modelId);
      return m?.exclusiveGpu && !isCloudModel(m);
    });

    const vramSystemGb = Number(
      this.externalProcesses
        .filter((p) => p.source === 'system')
        .reduce((s, p) => s + p.vramGb, 0)
        .toFixed(2)
    );
    const vramExternalGb = Number(
      this.externalProcesses
        .filter((p) => p.source === 'external')
        .reduce((s, p) => s + p.vramGb, 0)
        .toFixed(2)
    );

    const loadedLocalModels = this.models.filter(
      (m) => m.loaded && !isCloudModel(m) && m.vramBaseGb > 0
    );
    const vramLoadedModelsGb = Number(
      loadedLocalModels.reduce((s, m) => s + m.vramBaseGb, 0).toFixed(2)
    );

    const vramReservedTasksGb = Number(
      localRunning
        .reduce((s, t) => {
          const m = this.models.find((x) => x.id === t.modelId);
          if (!m || m.vramBaseGb === 0) return s;
          const extra = Math.max(0.35, t.estimatedVramGb - m.vramBaseGb);
          return s + extra;
        }, 0)
        .toFixed(2)
    );

    const vramTotalGb = 12.0;
    const vramUsedGb = Number(
      Math.min(
        vramTotalGb,
        vramSystemGb + vramExternalGb + vramLoadedModelsGb + vramReservedTasksGb
      ).toFixed(2)
    );
    const vramFreeGb = Number(Math.max(0, vramTotalGb - vramUsedGb).toFixed(2));

    const aiProcesses: GpuProcess[] = loadedLocalModels.map((m, idx) => ({
      pid: 31000 + idx * 17,
      name: `${
        m.engine === 'comfyui'
          ? 'python.exe (ComfyUI)'
          : m.engine === 'gsplat'
            ? 'brush_app.exe (3DGS)'
            : 'ollama_llama_server.exe'
      } · ${m.name}`,
      vramGb: Number(
        (m.vramBaseGb + (localRunning.some((t) => t.modelId === m.id) ? 0.35 : 0)).toFixed(2)
      ),
      source: 'kun-ai',
      modelId: m.id,
      canUnload: true,
    }));

    const hasLocalRunning = localRunning.length > 0;
    const hasGame = this.externalProcesses.some((p) => p.pid === 20488);
    const gpuUtil = hasLocalRunning
      ? Math.round(clamp(84 + (Math.random() - 0.5) * 14, 65, 99))
      : hasGame
        ? Math.round(clamp(76 + (Math.random() - 0.5) * 12, 55, 95))
        : Math.round(clamp(4 + Math.random() * 5, 1, 14));

    const gpuPower = hasLocalRunning
      ? 228 + Math.random() * 34
      : hasGame
        ? 245 + Math.random() * 25
        : 22 + Math.random() * 6;
    const fanPct = Math.round(clamp((this.simGpuTemp - 35) * 1.9, 30, 96));

    const osBaseRam = 13.2; // Windows + WSL2 Docker (Dify + LiteLLM capped at 12G)
    const gameRam = hasGame ? 12.8 : 0;
    const aiRam =
      loadedLocalModels.reduce((s, m) => s + m.ramBaseGb, 0) +
      localRunning.reduce((s, t) => {
        const m = this.models.find((x) => x.id === t.modelId);
        return s + (m ? Math.max(0.4, t.estimatedRamGb - m.ramBaseGb) : t.estimatedRamGb);
      }, 0);
    const ramUsedGb = Number(clamp(osBaseRam + gameRam + aiRam, 8, 63.5).toFixed(1));
    const ramTotalGb = 64.0;
    const commitUsedGb = Number(clamp(ramUsedGb * 1.18, 12, 78).toFixed(1));

    const isDdr4NoSensor = this.policy.simulateDdr4NoSensor;

    let overall: 'safe' | 'caution' | 'blocked' = 'safe';
    if (
      this.thermalTripped ||
      this.policy.gameMode ||
      vramUsedGb >= vramTotalGb - this.policy.vramSafetyMarginGb
    ) {
      overall = 'blocked';
    } else if (
      vramUsedGb >= 8.0 ||
      this.simGpuTemp >= this.policy.gpuTempTripC - 7 ||
      Boolean(runningExclusive)
    ) {
      overall = 'caution';
    }

    return {
      timestamp: now,
      hostName: 'WIN-4070TI-STUDIO',
      osLabel: 'Windows 11 Pro · WSL2 Docker (Dify + LiteLLM)',
      connectionMode: this.connection.mode,
      online: true,
      adminPrivilege: true,
      gpu: {
        name: 'NVIDIA GeForce RTX 4070 Ti',
        vramTotalGb,
        vramSystemGb,
        vramExternalGb,
        vramLoadedModelsGb,
        vramReservedTasksGb,
        vramUsedGb,
        vramFreeGb,
        utilizationPct: gpuUtil,
        tempC: { value: Number(this.simGpuTemp.toFixed(1)), unit: '°C', status: 'ok' },
        hotspotTempC: { value: Number((this.simGpuTemp + 11.4).toFixed(1)), unit: '°C', status: 'ok' },
        powerW: { value: Math.round(gpuPower), unit: 'W', status: 'ok' },
        powerLimitW: 285,
        fanRpmPct: { value: fanPct, unit: '%', status: 'ok' },
        processes: [...aiProcesses, ...this.externalProcesses],
      },
      cpu: {
        name: 'Desktop 16-Core CPU (LHM Sensor)',
        utilizationPct: hasLocalRunning
          ? Math.round(38 + Math.random() * 18)
          : hasGame
            ? Math.round(46 + Math.random() * 14)
            : Math.round(8 + Math.random() * 7),
        tempC: { value: Number(this.simCpuTemp.toFixed(1)), unit: '°C', status: 'ok' },
        powerW: {
          value: Math.round(hasLocalRunning ? 92 + Math.random() * 18 : 34 + Math.random() * 8),
          unit: 'W',
          status: 'ok',
        },
        clockGhz: { value: Number((hasLocalRunning ? 4.95 : 3.65).toFixed(2)), unit: 'GHz', status: 'ok' },
      },
      memory: {
        type: isDdr4NoSensor ? 'DDR4' : 'DDR5',
        totalGb: ramTotalGb,
        usedGb: ramUsedGb,
        availableGb: Number((ramTotalGb - ramUsedGb).toFixed(1)),
        commitUsedGb,
        commitLimitGb: 80.0,
        dimms: isDdr4NoSensor
          ? [
              { slot: 'DIMM #1 (32 GB)', tempC: null, status: 'unsupported' },
              { slot: 'DIMM #2 (32 GB)', tempC: null, status: 'unsupported' },
            ]
          : [
              { slot: 'DIMM #1 (32 GB DDR5)', tempC: Number((this.simRamTemp - 0.4).toFixed(1)), status: 'ok' },
              { slot: 'DIMM #2 (32 GB DDR5)', tempC: Number((this.simRamTemp + 0.5).toFixed(1)), status: 'ok' },
            ],
        maxTempC: isDdr4NoSensor
          ? { value: null, unit: '°C', status: 'unsupported', label: '硬件无 SPD 传感器' }
          : { value: Number((this.simRamTemp + 0.5).toFixed(1)), unit: '°C', status: 'ok' },
      },
      disk: {
        mount: 'E:\\AiStudio',
        label: 'NVMe 模型与资产盘',
        totalGb: 2000,
        freeGb: 1342,
        tempC: { value: 41.0, unit: '°C', status: 'ok' },
      },
      guardState: {
        overall,
        thermalTripped: this.thermalTripped,
        thermalReasons: this.thermalReasons,
        gameModeActive: this.policy.gameMode,
        activeExclusiveTaskId: runningExclusive?.id || null,
        activeExclusiveTaskName: runningExclusive?.title || null,
      },
    };
  }
}
