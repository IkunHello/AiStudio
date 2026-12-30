import type {
  DemoTokenRecord,
  GuardCheckRequest,
  GuardCheckResult,
  GuardPolicy,
  RoutingState,
  ServerConnectionConfig,
  SimScenarioId,
  TaskRecord,
} from '../types/protocol';
import type {
  IAiServerClient,
  StateListener,
  StudioStateSnapshot,
  SubmitTaskInput,
} from './client';
import { evaluateGuardCheck } from './guardEngine';
import { MockServerClient } from './mockServer';

/**
 * Kun AI Studio v3 — FastAPI BFF Contract Reference & Live REST/WS/SSE Client
 */

export interface BackendEndpointContract {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'WS' | 'SSE';
  path: string;
  purpose: string;
  status: 'ready' | 'live-wired';
}

export const BACKEND_API_CONTRACTS: BackendEndpointContract[] = [
  {
    method: 'WS',
    path: '/ws/live',
    purpose: '1s 实时推送 NVML+psutil+LHM 硬件快照、外部进程雷达、ComfyUI 步进与 3DGS 训练阶段进度',
    status: 'live-wired',
  },
  {
    method: 'SSE',
    path: '/api/v1/chat/stream',
    purpose: '代理 Dify Workflow SSE 流式输出（内置 15s 心跳防 Cloudflare 524 超时）',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/voice/transcribe',
    purpose: '接收手机录音（webm/m4a）经 CPU SenseVoice ONNX 转写文本（0 显存占用）',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/guard/check',
    purpose: '服务端权威防爆门禁（四段显存 / 64G 内存 / 温度滞回 / 外部游戏进程 / 云端兜底建议）',
    status: 'live-wired',
  },
  {
    method: 'PATCH',
    path: '/api/v1/guard/policy',
    purpose: '动态调整显存安全垫、温度熔断线、自动释放空闲 Ollama 与串行排队策略',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/routing/mode',
    purpose: '一键切换全局算力路由（智能混合 / 云端优先 / 纯本地隐私）与重度媒体云端兜底',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/tasks',
    purpose: '提交生图 / 视频 / Hunyuan3D / 3DGS 异步任务，获取全局 GPU 互斥锁并归档资产',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/tasks/upload-video',
    purpose: '流式上传手机实拍视频（.mp4/.mov）供本机 COLMAP + Brush 3DGS 重建',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/internal/dispatch/{kind}',
    purpose: '供 Dify HTTP 节点回调的内部调度口（防 Dify 绕过门禁或同步超时）',
    status: 'ready',
  },
  {
    method: 'GET',
    path: '/api/v1/assets/{id}/file/{variant}',
    purpose: '资产库文件分发（支持 HTTP Range 分片流式读取视频 / GLB / .ksplat）',
    status: 'live-wired',
  },
  {
    method: 'GET',
    path: '/api/v1/assets/{id}/export/ue5',
    purpose: '动态打包下载 UE5 资产包（完整 .ply/.glb + 坐标与缩放清单）',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/models/{id}/unload',
    purpose: '下发显存强清指令（Ollama keep_alive=0 / ComfyUI /free）',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/emergency-stop',
    purpose: '全局 Kill Switch，立即中止 ComfyUI/3DGS 并强清所有本地驻留显存',
    status: 'live-wired',
  },
  {
    method: 'POST',
    path: '/api/v1/auth/demo-token',
    purpose: '签发带过期时间与配额上限的面试官只读演示链接（Portfolio Demo）',
    status: 'live-wired',
  },
];

/**
 * LiveServerClient binds directly to apps/server FastAPI BFF over REST + WS + SSE.
 * Maintains a synchronized local snapshot so synchronous React selectors remain zero-flicker.
 */
export class LiveServerClient implements IAiServerClient {
  private listeners = new Set<StateListener>();
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private state: StudioStateSnapshot;
  private baseUrl: string;
  private token: string;

  constructor(baseUrl: string, token = '') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.token = token;
    const bootstrap = new MockServerClient();
    const initial = bootstrap.getSnapshot();
    this.state = {
      ...initial,
      hardware: {
        ...initial.hardware,
        online: false,
        connectionMode: 'lan',
      },
      connection: {
        ...initial.connection,
        mode: 'lan',
        lanEndpoint: this.baseUrl,
      },
    };
  }

  private headers(json = true): HeadersInit {
    const h: Record<string, string> = {};
    if (json) h['Content-Type'] = 'application/json';
    if (this.token) h['Authorization'] = `Bearer ${this.token}`;
    return h;
  }

  start(): void {
    void this.fetchInitial();
    this.connectWs();
  }

  stop(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): StudioStateSnapshot {
    return this.state;
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn(this.state));
  }

  private async fetchInitial(): Promise<void> {
    try {
      const [modelsRes, assetsRes, tasksRes] = await Promise.all([
        fetch(`${this.baseUrl}/api/v1/models`, { headers: this.headers(false) }),
        fetch(`${this.baseUrl}/api/v1/assets`, { headers: this.headers(false) }),
        fetch(`${this.baseUrl}/api/v1/tasks`, { headers: this.headers(false) }),
      ]);
      if (modelsRes.ok) {
        const models = await modelsRes.json();
        if (Array.isArray(models) && models.length > 0) {
          this.state = { ...this.state, models };
        }
      }
      if (assetsRes.ok) {
        const assets = await assetsRes.json();
        if (Array.isArray(assets)) {
          this.state = { ...this.state, assets };
        }
      }
      if (tasksRes.ok) {
        const tasks = await tasksRes.json();
        if (Array.isArray(tasks)) {
          this.state = { ...this.state, tasks };
        }
      }
      this.emit();
    } catch {
      // Keep waiting for WS reconnect when host is offline
    }
  }

  private connectWs(): void {
    try {
      const wsUrl = `${this.baseUrl.replace(/^http/, 'ws')}/ws/live`;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        this.state = {
          ...this.state,
          hardware: { ...this.state.hardware, online: true },
        };
        this.emit();
      };

      ws.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload.hardware) {
            const point = payload.telemetryPoint;
            this.state = {
              ...this.state,
              hardware: payload.hardware,
              history: point
                ? [...this.state.history.slice(-59), point]
                : this.state.history,
              tasks: Array.isArray(payload.tasks) ? payload.tasks : this.state.tasks,
              routing: payload.routing ? { ...this.state.routing, ...payload.routing } : this.state.routing,
            };
            this.emit();
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        this.state = {
          ...this.state,
          hardware: { ...this.state.hardware, online: false },
        };
        this.emit();
        this.reconnectTimer = window.setTimeout(() => this.connectWs(), 4000);
      };
    } catch {
      this.reconnectTimer = window.setTimeout(() => this.connectWs(), 5000);
    }
  }

  checkGuard(req: GuardCheckRequest): GuardCheckResult {
    return evaluateGuardCheck(req, this.state.hardware, this.state.policy, this.state.models);
  }

  updatePolicy(patch: Partial<GuardPolicy>): void {
    this.state = { ...this.state, policy: { ...this.state.policy, ...patch } };
    this.emit();
    void fetch(`${this.baseUrl}/api/v1/guard/policy`, {
      method: 'PATCH',
      headers: this.headers(),
      body: JSON.stringify(patch),
    }).catch(() => undefined);
  }

  updateRouting(patch: Partial<RoutingState>): void {
    this.state = { ...this.state, routing: { ...this.state.routing, ...patch } };
    this.emit();
    void fetch(`${this.baseUrl}/api/v1/routing/mode`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(patch),
    }).catch(() => undefined);
  }

  loadModel(modelId: string): { ok: boolean; reason?: string } {
    const guard = this.checkGuard({ actionType: 'load-model', modelId });
    if (!guard.allowed) return { ok: false, reason: guard.blockers[0]?.detail };
    void fetch(`${this.baseUrl}/api/v1/models/${encodeURIComponent(modelId)}/load`, {
      method: 'POST',
      headers: this.headers(),
    }).catch(() => undefined);
    return { ok: true };
  }

  unloadModel(modelId: string): void {
    void fetch(`${this.baseUrl}/api/v1/models/${encodeURIComponent(modelId)}/unload`, {
      method: 'POST',
      headers: this.headers(),
    }).catch(() => undefined);
  }

  unloadAllIdleModels(): number {
    const idle = this.state.models.filter((m) => m.loaded && m.vramBaseGb > 0);
    idle.forEach((m) => this.unloadModel(m.id));
    return idle.length;
  }

  submitTask(input: SubmitTaskInput): { ok: boolean; task?: TaskRecord; guard: GuardCheckResult } {
    const guard = this.checkGuard({
      actionType: 'run-task',
      modelId: input.modelId,
      taskCategory: input.category,
      params: input.params,
    });
    if (!guard.allowed) return { ok: false, guard };

    if (input.category === 'text') {
      void this.streamChat(input);
      return { ok: true, guard };
    }

    void fetch(`${this.baseUrl}/api/v1/tasks`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(input),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((created) => {
        if (created?.task) {
          this.state = { ...this.state, tasks: [created.task, ...this.state.tasks] };
          this.emit();
        }
      })
      .catch(() => undefined);

    return { ok: true, guard };
  }

  private async streamChat(input: SubmitTaskInput): Promise<void> {
    const now = Date.now();
    const userId = `u-${now}`;
    const assistantId = `a-${now}`;
    const model = this.state.models.find((m) => m.id === input.modelId);

    this.state = {
      ...this.state,
      chatMessages: [
        ...this.state.chatMessages,
        { id: userId, role: 'user', content: input.prompt, voiceInput: input.voiceInput, createdAt: now },
        {
          id: assistantId,
          role: 'assistant',
          modelName: model?.name || input.modelId,
          routeSource: model?.computeSource || 'cloud-api',
          content: '',
          streaming: true,
          createdAt: now + 1,
        },
      ],
    };
    this.emit();

    try {
      const resp = await fetch(`${this.baseUrl}/api/v1/chat/stream`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          prompt: input.prompt,
          modelId: input.modelId,
          routeMode: this.state.routing.mode,
        }),
      });
      if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.delta) {
              this.state = {
                ...this.state,
                chatMessages: this.state.chatMessages.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + evt.delta } : m
                ),
              };
              this.emit();
            }
          } catch {
            // skip heartbeat or non-json lines
          }
        }
      }
    } catch (err) {
      this.state = {
        ...this.state,
        chatMessages: this.state.chatMessages.map((m) =>
          m.id === assistantId
            ? { ...m, content: `连接 FastAPI BFF 失败：${String(err)}` }
            : m
        ),
      };
    } finally {
      this.state = {
        ...this.state,
        chatMessages: this.state.chatMessages.map((m) =>
          m.id === assistantId ? { ...m, streaming: false } : m
        ),
      };
      this.emit();
    }
  }

  cancelTask(taskId: string): void {
    void fetch(`${this.baseUrl}/api/v1/tasks/${encodeURIComponent(taskId)}/cancel`, {
      method: 'POST',
      headers: this.headers(),
    }).catch(() => undefined);
  }

  emergencyStop(): void {
    void fetch(`${this.baseUrl}/api/v1/emergency-stop`, {
      method: 'POST',
      headers: this.headers(),
    }).catch(() => undefined);
  }

  clearChat(): void {
    this.state = { ...this.state, chatMessages: [] };
    this.emit();
  }

  async transcribeVoiceBlob(blob?: Blob, fallbackText?: string): Promise<string> {
    if (!blob) return fallbackText || '';
    const form = new FormData();
    form.append('file', blob, 'voice.webm');
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/voice/transcribe`, {
        method: 'POST',
        headers: this.headers(false),
        body: form,
      });
      if (res.ok) {
        const data = await res.json();
        return data.text || '';
      }
    } catch {
      // fall through
    }
    return fallbackText || '';
  }

  async uploadVideoFile(file: File): Promise<{ uploadId: string; filename: string; sizeMb: number }> {
    const form = new FormData();
    form.append('file', file, file.name);
    const res = await fetch(`${this.baseUrl}/api/v1/tasks/upload-video`, {
      method: 'POST',
      headers: this.headers(false),
      body: form,
    });
    if (!res.ok) {
      throw new Error(`视频上传失败 (HTTP ${res.status})`);
    }
    return res.json();
  }

  exportAssetForUe5(assetId: string): { filename: string; content: string } | null {
    window.open(`${this.baseUrl}/api/v1/assets/${encodeURIComponent(assetId)}/export/ue5`, '_blank');
    return null;
  }

  updateConnection(patch: Partial<ServerConnectionConfig>): void {
    this.state = { ...this.state, connection: { ...this.state.connection, ...patch } };
    if (patch.lanEndpoint) this.baseUrl = patch.lanEndpoint.replace(/\/$/, '');
    this.emit();
  }

  createApiKey(name: string, scope: 'full' | 'inference-only'): void {
    const newKey = {
      id: `key-${Date.now()}`,
      name,
      prefix: `sk-kun-${Math.random().toString(16).slice(2, 6)}...live`,
      createdAt: new Date().toISOString().slice(0, 10),
      lastUsed: '尚未使用',
      scope,
    };
    this.state = {
      ...this.state,
      connection: { ...this.state.connection, apiKeys: [newKey, ...this.state.connection.apiKeys] },
    };
    this.emit();
  }

  revokeApiKey(id: string): void {
    this.state = {
      ...this.state,
      connection: {
        ...this.state.connection,
        apiKeys: this.state.connection.apiKeys.filter((k) => k.id !== id),
      },
    };
    this.emit();
  }

  createDemoToken(label: string, maxQuota: number): DemoTokenRecord {
    const rec: DemoTokenRecord = {
      id: `demo-${Date.now()}`,
      label,
      url: `${this.baseUrl}/?demo_token=pending`,
      expiresAt: new Date(Date.now() + 86400 * 1000 * 7).toISOString().slice(0, 10),
      remainingQuota: maxQuota,
      maxQuota,
    };
    void fetch(`${this.baseUrl}/api/v1/auth/demo-token`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ label, max_quota: maxQuota }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.url) {
          this.state = {
            ...this.state,
            connection: {
              ...this.state.connection,
              demoTokens: [data, ...this.state.connection.demoTokens],
            },
          };
          this.emit();
        }
      })
      .catch(() => undefined);
    return rec;
  }

  revokeDemoToken(id: string): void {
    this.state = {
      ...this.state,
      connection: {
        ...this.state.connection,
        demoTokens: this.state.connection.demoTokens.filter((d) => d.id !== id),
      },
    };
    this.emit();
  }

  triggerScenario(_scenario: SimScenarioId): void {
    // Only active in simulation mode
  }
}
