import type {
  ChatMessage,
  GuardCheckRequest,
  GuardCheckResult,
  GuardPolicy,
  HardwareSnapshot,
  ModelCategory,
  ModelProfile,
  ServerConnectionConfig,
  SimScenarioId,
  TaskRecord,
  TelemetryPoint,
} from '../types/protocol';

export interface StudioStateSnapshot {
  hardware: HardwareSnapshot;
  history: TelemetryPoint[];
  models: ModelProfile[];
  tasks: TaskRecord[];
  chatMessages: ChatMessage[];
  policy: GuardPolicy;
  connection: ServerConnectionConfig;
}

export type StateListener = (state: StudioStateSnapshot) => void;

export interface SubmitTaskInput {
  category: ModelCategory;
  modelId: string;
  prompt: string;
  params?: {
    contextLength?: number;
    resolution?: string;
    durationSec?: number;
    steps?: number;
  };
}

/**
 * Unified Interface between the Web Cloud Platform and the Backend Host.
 * - Phase 1 uses MockServerClient (high-fidelity local hardware & guard simulator).
 * - Phase 2 seamlessly swaps in LiveServerClient (REST + WebSocket to Windows Host / Cloud Relay).
 */
export interface IAiServerClient {
  start(): void;
  stop(): void;
  subscribe(listener: StateListener): () => void;
  getSnapshot(): StudioStateSnapshot;

  // Resource Guard
  checkGuard(req: GuardCheckRequest): GuardCheckResult;
  updatePolicy(patch: Partial<GuardPolicy>): void;

  // Model Slot Management
  loadModel(modelId: string): { ok: boolean; reason?: string };
  unloadModel(modelId: string): void;
  unloadAllIdleModels(): number;

  // Tasks & Workbench
  submitTask(input: SubmitTaskInput): { ok: boolean; task?: TaskRecord; guard: GuardCheckResult };
  cancelTask(taskId: string): void;
  emergencyStop(): void;
  clearChat(): void;

  // Connection & API Keys
  updateConnection(patch: Partial<ServerConnectionConfig>): void;
  createApiKey(name: string, scope: 'full' | 'inference-only'): void;
  revokeApiKey(id: string): void;

  // Phase 1 Simulation Lab helpers
  triggerScenario(scenario: SimScenarioId): void;
}
