import { INITIAL_MODELS } from '../data/models';
import type {
  ChatMessage,
  GuardCheckRequest,
  GuardCheckResult,
  GuardPolicy,
  GpuProcess,
  HardwareSnapshot,
  ModelProfile,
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

function makeArtworkSvg(title: string, prompt: string, kind: 'image' | 'video'): string {
  const palette =
    kind === 'video'
      ? ['#0f172a', '#1e3a8a', '#312e81', '#7dd3fc']
      : ['#111827', '#1f2937', '#3b82f6', '#a78bfa'];
  const safePrompt = prompt.slice(0, 42).replace(/[<>&"]/g, '');
  const safeTitle = title.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${palette[0]}"/>
        <stop offset="55%" stop-color="${palette[1]}"/>
        <stop offset="100%" stop-color="${palette[2]}"/>
      </linearGradient>
      <radialGradient id="orb" cx="72%" cy="30%" r="48%">
        <stop offset="0%" stop-color="${palette[3]}" stop-opacity="0.48"/>
        <stop offset="100%" stop-color="${palette[3]}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="800" height="500" fill="url(#bg)"/>
    <rect width="800" height="500" fill="url(#orb)"/>
    <g opacity="0.14" stroke="#ffffff" stroke-width="1">
      <line x1="0" y1="125" x2="800" y2="125"/>
      <line x1="0" y1="250" x2="800" y2="250"/>
      <line x1="0" y1="375" x2="800" y2="375"/>
      <line x1="200" y1="0" x2="200" y2="500"/>
      <line x1="400" y1="0" x2="400" y2="500"/>
      <line x1="600" y1="0" x2="600" y2="500"/>
    </g>
    <circle cx="570" cy="180" r="95" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    <circle cx="570" cy="180" r="145" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>
    <rect x="44" y="346" width="712" height="110" rx="16" fill="rgba(14,15,18,0.62)" stroke="rgba(255,255,255,0.14)"/>
    <text x="68" y="384" fill="#93c5fd" font-family="Inter, sans-serif" font-size="14" font-weight="600" letter-spacing="1.2">${kind === 'video' ? 'SIMULATED VIDEO FRAME · COMFYUI' : 'SIMULATED IMAGE RENDER · COMFYUI'}</text>
    <text x="68" y="414" fill="#f8fafc" font-family="Inter, sans-serif" font-size="22" font-weight="600">${safeTitle}</text>
    <text x="68" y="440" fill="#9ca3af" font-family="Inter, sans-serif" font-size="14">${safePrompt || 'Generated on RTX 4070 Ti 12GB'}</text>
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
};

const DEFAULT_CONNECTION: ServerConnectionConfig = {
  mode: 'simulation',
  lanEndpoint: 'http://192.168.1.108:8420',
  cloudRelayUrl: 'wss://relay.kun-ai.studio/v1/host/win-4070ti',
  hostToken: 'kun_host_4070ti_••••••••8f2a',
  apiKeys: [
    {
      id: 'key-1',
      name: 'Open WebUI / 手机客户端',
      prefix: 'sk-kun-9a4e...72c1',
      createdAt: '2026-12-18',
      lastUsed: '2 分钟前',
      scope: 'inference-only',
    },
    {
      id: 'key-2',
      name: 'IDE 代码补全 (VSCode)',
      prefix: 'sk-kun-3b81...e904',
      createdAt: '2026-12-20',
      lastUsed: '刚刚',
      scope: 'inference-only',
    },
  ],
};

export class MockServerClient implements IAiServerClient {
  private listeners = new Set<StateListener>();
  private timer: number | null = null;

  private policy: GuardPolicy = { ...DEFAULT_POLICY };
  private connection: ServerConnectionConfig = {
    ...DEFAULT_CONNECTION,
    apiKeys: [...DEFAULT_CONNECTION.apiKeys],
  };
  private models: ModelProfile[] = INITIAL_MODELS.map((m) => ({ ...m }));
  private tasks: TaskRecord[] = [];
  private chatMessages: ChatMessage[] = [];
  private history: TelemetryPoint[] = [];

  // Simulated dynamic physics state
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
    // Seed initial realistic completed tasks & gallery artifacts
    const now = Date.now();
    this.tasks = [
      {
        id: 'task-seed-1',
        title: '建筑概念光影渲染 · 1024×1024',
        category: 'image',
        modelId: 'z-image-turbo',
        modelName: 'Z-Image-Turbo',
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
          id: 'art-1',
          kind: 'image',
          title: '极简建筑光影概念图',
          previewDataUrl: makeArtworkSvg(
            '极简建筑光影概念图',
            'Minimalist concrete gallery interior with soft morning sunbeams',
            'image'
          ),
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
        prompt: 'Slow cinematic drone pan over misty cedar forest at dawn, 540p 5s',
        status: 'blocked',
        progressPct: 0,
        stepLabel: '已被防爆门禁拦截',
        createdAt: now - 1000 * 60 * 9,
        estimatedVramGb: 10.6,
        estimatedRamGb: 33.0,
        blockReason: '显存溢出风险：当前 Qwen3-14B 已驻留 9.2 GB，叠加后预计 21.0 GB > 安全上限 11.0 GB。',
        params: { durationSec: 5, resolution: '960x540' },
      },
    ];

    this.chatMessages = [
      {
        id: 'msg-welcome',
        role: 'assistant',
        modelName: 'Qwen3-14B',
        createdAt: now - 1000 * 60 * 5,
        content:
          '你好，我是运行在你 Windows 算力主机（RTX 4070 Ti 12GB · 64GB RAM）上的本地 AI 助手。\n\n当前为 **Web 端云台仿真模式**：你可以直接在这里发起对话、测试生图或生视频，并实时观察右侧 **Resource Guard 显存防爆门禁** 如何在显存不足或高温时自动拦截高风险任务。',
        metrics: { ttftMs: 280, tokensPerSec: 41.8, vramUsedGb: 9.2 },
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
      chatMessages: this.chatMessages,
      policy: this.policy,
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

  loadModel(modelId: string): { ok: boolean; reason?: string } {
    const model = this.models.find((m) => m.id === modelId);
    if (!model) return { ok: false, reason: '模型不存在' };
    if (model.loaded) return { ok: true };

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
    // Do not unload if actively running a task with this model; cancel task first if needed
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
      if (m.loaded && !runningIds.has(m.id)) {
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
    const guard = this.checkGuard({
      actionType: 'run-task',
      modelId: input.modelId,
      taskCategory: input.category,
      params: input.params,
    });

    const now = Date.now();
    const id = `task-${now}-${Math.random().toString(36).slice(2, 6)}`;

    if (!guard.allowed || !model) {
      // Record blocked attempt in audit history!
      if (model) {
        const blockedTask: TaskRecord = {
          id,
          title: `${model.name} · ${input.prompt.slice(0, 22) || '任务请求'}`,
          category: input.category,
          modelId: model.id,
          modelName: model.name,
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

    if (input.category === 'text') {
      const userMsg: ChatMessage = {
        id: `u-${now}`,
        role: 'user',
        content: input.prompt,
        createdAt: now,
      };
      const assistantMsg: ChatMessage = {
        id: `a-${now}`,
        role: 'assistant',
        modelName: model.name,
        content: '',
        createdAt: now + 1,
        streaming: true,
      };
      this.chatMessages = [...this.chatMessages, userMsg, assistantMsg];
    }

    const task: TaskRecord = {
      id,
      title:
        input.category === 'text'
          ? `对话推理 · ${model.name}`
          : input.category === 'image'
            ? `AI 生图 · ${input.params?.resolution || '1024x1024'}`
            : input.category === 'video'
              ? `AI 视频 · ${input.params?.durationSec || 5}s`
              : `音频转写 · ${model.name}`,
      category: input.category,
      modelId: model.id,
      modelName: model.name,
      prompt: input.prompt,
      status: guard.willQueue ? 'queued' : 'running',
      progressPct: guard.willQueue ? 0 : 4,
      stepLabel: guard.willQueue ? '安全串行队列等待中（待显存释放）' : '正在加载权重并锁定显存...',
      createdAt: now,
      startedAt: guard.willQueue ? undefined : now,
      estimatedVramGb: fullCost.vramGb,
      estimatedRamGb: fullCost.ramGb,
      params: (input.params as Record<string, string | number>) || {},
    };

    if (!guard.willQueue) {
      this.models = this.models.map((m) =>
        m.id === model.id ? { ...m, loaded: true, installed: true, lastUsedAt: now } : m
      );
    }

    this.tasks = [task, ...this.tasks].slice(0, 40);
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
        ? { ...t, status: 'cancelled', stepLabel: '紧急停止（Emergency Stop）触发，已强清资源', completedAt: now }
        : t
    );
    this.models = this.models.map((m) => ({ ...m, loaded: false }));
    this.chatMessages = this.chatMessages.map((m) =>
      m.streaming ? { ...m, streaming: false, content: m.content + '\n\n*[触发紧急停止，已释放所有显存]*' } : m
    );
    this.hardware = this.buildHardwareSnapshot(now);
    this.emit();
  }

  clearChat(): void {
    this.chatMessages = [];
    this.emit();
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
      this.models = this.models.map((m) => ({ ...m, loaded: false }));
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
      // Unload others, load Qwen3-14B and start a long streaming task
      this.models = this.models.map((m) => ({
        ...m,
        loaded: m.id === 'qwen3-14b-q4',
      }));
      this.hardware = this.buildHardwareSnapshot(now);
      this.submitTask({
        category: 'text',
        modelId: 'qwen3-14b-q4',
        prompt: '帮我详细分析一套基于 RTX 4070 Ti 12GB + 64GB 内存的本地 AI 架构优化与量化选型方案。',
        params: { contextLength: 16384 },
      });
    } else if (scenario === 'run-video-offload') {
      // Clear models & external game so Wan 2.2 14B can run cleanly to showcase 64G RAM offload!
      this.externalProcesses = this.externalProcesses.filter((p) => p.pid !== 20488);
      this.models = this.models.map((m) => ({ ...m, loaded: false }));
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
      // Hysteresis recovery check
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
    const hasRunning = runningTasks.length > 0;
    const hasGame = this.externalProcesses.some((p) => p.pid === 20488);

    // 1. Advance running tasks & streaming text
    let anyFinished = false;
    this.tasks = this.tasks.map((task) => {
      if (task.status !== 'running') return task;

      const stepInc =
        task.category === 'text'
          ? 14
          : task.category === 'image'
            ? 16
            : task.category === 'video'
              ? 6
              : 22;

      const nextPct = Math.min(100, task.progressPct + stepInc + Math.floor(Math.random() * 4));

      // Stream tokens into chat message if text task
      if (task.category === 'text') {
        const sampleReply = `针对 **RTX 4070 Ti 12GB + 64GB 内存** 的本地后台方案，核心优化建议如下：\n\n1. **显存分层与防爆**：Windows 桌面常驻约 1.0~1.2 GB 显存，安全可用空间约 **10.5 GB**。当前模型 \`${task.modelName}\` 通过 Resource Guard 逻辑账本锁保护，确保绝不会在推理期间因并发请求导致 CUDA OOM。\n2. **善用 64GB 系统内存优势**：对于超过 12GB 的前沿模型（例如 **Qwen3-30B-A3B MoE** 或 **Wan 2.2 14B**），利用 GGUF 量化 + 智能 CPU Offload，把热层留在 4070 Ti 显存、冷权重放在 64GB 内存，兼顾画质与稳定性。\n3. **自动卸载与热保护**：任务空闲后可一键释放显存槽位，配合 GPU 83°C / 内存 60°C 滞回温控，适合 7×24 小时作为家庭私有云 AI 后台运行。`;
        const targetChars = Math.floor((nextPct / 100) * sampleReply.length);
        this.chatMessages = this.chatMessages.map((msg) =>
          msg.streaming
            ? {
                ...msg,
                content: sampleReply.slice(0, targetChars),
                streaming: nextPct < 100,
                metrics:
                  nextPct >= 100
                    ? {
                        ttftMs: 240 + Math.floor(Math.random() * 110),
                        tokensPerSec: Number((36 + Math.random() * 14).toFixed(1)),
                        vramUsedGb: task.estimatedVramGb,
                      }
                    : msg.metrics,
              }
            : msg
        );
      }

      if (nextPct >= 100) {
        anyFinished = true;
        const peakVram = Number((task.estimatedVramGb + 0.15).toFixed(2));
        const peakRam = Number((task.estimatedRamGb + 0.4).toFixed(2));

        // Calibrate model profile with observed peaks
        this.models = this.models.map((m) =>
          m.id === task.modelId
            ? {
                ...m,
                lastPeakVramGb: peakVram,
                lastPeakRamGb: peakRam,
                lastUsedAt: now,
                // Auto-free VRAM for heavy ComfyUI image/video tasks after completion
                loaded: task.category === 'text' ? true : false,
              }
            : m
        );

        const artifact =
          task.category === 'image' || task.category === 'video'
            ? {
                id: `art-${now}`,
                kind: task.category as 'image' | 'video',
                title: `${task.modelName} 成品`,
                previewDataUrl: makeArtworkSvg(task.title, task.prompt, task.category),
                meta: {
                  模型: task.modelName,
                  峰值显存: `${peakVram} GB`,
                  峰值内存: `${peakRam} GB`,
                  状态: '已校验归档',
                },
                createdAt: now,
              }
            : undefined;

        return {
          ...task,
          status: 'completed',
          progressPct: 100,
          stepLabel:
            task.category === 'text'
              ? '推理完成（模型保留在显存槽位供快速续聊）'
              : '生成完成并已自动释放显存',
          completedAt: now,
          peakVramGb: peakVram,
          peakRamGb: peakRam,
          speedMetric:
            task.category === 'text'
              ? '42.3 tok/s'
              : task.category === 'image'
                ? '5.2 秒 / 张'
                : '模拟 5s 片段完成',
          artifact,
        };
      }

      const stepLabel =
        task.category === 'text'
          ? `流式生成中 (${nextPct}%) · 41.6 tok/s`
          : task.category === 'image'
            ? nextPct < 30
              ? '加载 ComfyUI 权重至 4070 Ti 显存...'
              : nextPct < 85
                ? `去噪采样中 (${Math.max(1, Math.round((nextPct / 100) * 8))}/8 步)...`
                : 'VAE 解码并校验成品...'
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

    // 2. If safe-queue has queued tasks and no running exclusive task, promote oldest queued task
    if (anyFinished || !hasRunning) {
      const stillRunningExclusive = this.tasks.some((t) => {
        if (t.status !== 'running') return false;
        const m = this.models.find((x) => x.id === t.modelId);
        return m?.exclusiveGpu;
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
            m.id === queued.modelId ? { ...m, loaded: true, lastUsedAt: now } : m
          );
        }
      }
    }

    // 3. Smooth thermal physics simulation
    const targetGpuTemp =
      now < this.forcedOverheatUntil
        ? Math.max(this.policy.gpuTempTripC + 3.2, 86.2)
        : hasRunning
          ? 72.5
          : hasGame
            ? 74.0
            : 46.5;

    const targetCpuTemp = hasRunning ? 66.0 : hasGame ? 69.0 : 43.5;
    const targetRamTemp = hasRunning
      ? runningTasks.some((t) => t.estimatedRamGb > 15)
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

    // 4. Rebuild hardware snapshot & push history ring buffer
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
    const runningExclusive = runningTasks.find((t) => {
      const m = this.models.find((x) => x.id === t.modelId);
      return m?.exclusiveGpu;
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

    const loadedModels = this.models.filter((m) => m.loaded);
    const vramLoadedModelsGb = Number(
      loadedModels.reduce((s, m) => s + m.vramBaseGb, 0).toFixed(2)
    );

    // Extra dynamic activation/KV VRAM for actively running tasks
    const vramReservedTasksGb = Number(
      runningTasks
        .reduce((s, t) => {
          const m = this.models.find((x) => x.id === t.modelId);
          const extra = m ? Math.max(0.35, t.estimatedVramGb - m.vramBaseGb) : t.estimatedVramGb;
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

    const aiProcesses: GpuProcess[] = loadedModels.map((m, idx) => ({
      pid: 31000 + idx * 17,
      name: `${m.engine === 'comfyui' ? 'python.exe (ComfyUI)' : 'ollama_llama_server.exe'} · ${m.name}`,
      vramGb: Number(
        (
          m.vramBaseGb +
          (runningTasks.some((t) => t.modelId === m.id) ? 0.35 : 0)
        ).toFixed(2)
      ),
      source: 'kun-ai',
      modelId: m.id,
      canUnload: true,
    }));

    const hasRunning = runningTasks.length > 0;
    const hasGame = this.externalProcesses.some((p) => p.pid === 20488);
    const gpuUtil = hasRunning
      ? Math.round(clamp(84 + (Math.random() - 0.5) * 14, 65, 99))
      : hasGame
        ? Math.round(clamp(76 + (Math.random() - 0.5) * 12, 55, 95))
        : Math.round(clamp(4 + Math.random() * 5, 1, 14));

    const gpuPower = hasRunning ? 228 + Math.random() * 34 : hasGame ? 245 + Math.random() * 25 : 22 + Math.random() * 6;
    const fanPct = Math.round(clamp((this.simGpuTemp - 35) * 1.9, 30, 96));

    // RAM math (64 GB total)
    const osBaseRam = 11.4;
    const gameRam = hasGame ? 12.8 : 0;
    const aiRam = loadedModels.reduce((s, m) => s + m.ramBaseGb, 0) +
      runningTasks.reduce((s, t) => {
        const m = this.models.find((x) => x.id === t.modelId);
        return s + (m ? Math.max(0.4, t.estimatedRamGb - m.ramBaseGb) : t.estimatedRamGb);
      }, 0);
    const ramUsedGb = Number(clamp(osBaseRam + gameRam + aiRam, 8, 63.5).toFixed(1));
    const ramTotalGb = 64.0;
    const commitUsedGb = Number(clamp(ramUsedGb * 1.18, 12, 78).toFixed(1));

    const isDdr4NoSensor = this.policy.simulateDdr4NoSensor;

    let overall: 'safe' | 'caution' | 'blocked' = 'safe';
    if (this.thermalTripped || this.policy.gameMode || vramUsedGb >= vramTotalGb - this.policy.vramSafetyMarginGb) {
      overall = 'blocked';
    } else if (vramUsedGb >= 8.0 || this.simGpuTemp >= this.policy.gpuTempTripC - 7 || Boolean(runningExclusive)) {
      overall = 'caution';
    }

    return {
      timestamp: now,
      hostName: 'WIN-4070TI-STUDIO',
      osLabel: 'Windows 11 Pro · NVIDIA Driver 572.xx',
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
        utilizationPct: hasRunning ? Math.round(38 + Math.random() * 18) : hasGame ? Math.round(46 + Math.random() * 14) : Math.round(8 + Math.random() * 7),
        tempC: { value: Number(this.simCpuTemp.toFixed(1)), unit: '°C', status: 'ok' },
        powerW: { value: Math.round(hasRunning ? 92 + Math.random() * 18 : 34 + Math.random() * 8), unit: 'W', status: 'ok' },
        clockGhz: { value: Number((hasRunning ? 4.95 : 3.65).toFixed(2)), unit: 'GHz', status: 'ok' },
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
        label: 'NVMe 模型与作品盘',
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
