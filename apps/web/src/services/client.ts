import type {
  AssetRecord,
  ChatMessage,
  DemoTokenRecord,
  GuardCheckRequest,
  GuardCheckResult,
  GuardPolicy,
  HardwareSnapshot,
  ModelCategory,
  ModelProfile,
  RoutingState,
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
  assets: AssetRecord[];
  chatMessages: ChatMessage[];
  policy: GuardPolicy;
  routing: RoutingState;
  connection: ServerConnectionConfig;
}

export type StateListener = (state: StudioStateSnapshot) => void;

export interface SubmitTaskInput {
  category: ModelCategory;
  modelId: string;
  prompt: string;
  voiceInput?: boolean;
  params?: {
    contextLength?: number;
    resolution?: string;
    durationSec?: number;
    steps?: number;
    octreeRes?: number;
    splatFrames?: number;
    videoFileName?: string;
    uploadId?: string;
    comfyImageName?: string;
  };
}

/**
 * Unified Interface between the Web/PWA Frontend and the Backend Host.
 * - Simulation mode uses MockServerClient (high-fidelity local hardware, 3D/3DGS, & guard simulator).
 * - Live mode swaps in LiveServerClient (FastAPI BFF REST + WS /ws/live + Dify SSE).
 */
export interface IAiServerClient {
  start(): void;
  stop(): void;
  subscribe(listener: StateListener): () => void;
  getSnapshot(): StudioStateSnapshot;

  // Resource Guard
  checkGuard(req: GuardCheckRequest): GuardCheckResult;
  updatePolicy(patch: Partial<GuardPolicy>): void;

  // Hybrid Compute Routing
  updateRouting(patch: Partial<RoutingState>): void;

  // Model Slot Management
  loadModel(modelId: string): { ok: boolean; reason?: string };
  unloadModel(modelId: string): void;
  unloadAllIdleModels(): number;

  // Tasks, Multimodal Workbench & Voice
  submitTask(input: SubmitTaskInput): { ok: boolean; task?: TaskRecord; guard: GuardCheckResult };
  cancelTask(taskId: string): void;
  emergencyStop(): void;
  clearChat(): void;
  transcribeVoiceBlob(blob?: Blob, fallbackText?: string): Promise<string>;
  synthesizeSpeech(text: string): Promise<string | null>;
  uploadVideoFile(file: File): Promise<{ uploadId: string; filename: string; sizeMb: number }>;
  uploadReferenceImage(
    file: File
  ): Promise<{ uploadId: string; filename: string; comfyName: string; sizeMb: number }>;

  // Assets & UE5 Export
  exportAssetForUe5(assetId: string): { filename: string; content: string } | null;

  // Connection, API Keys & Portfolio Demo Tokens
  updateConnection(patch: Partial<ServerConnectionConfig>): void;
  createApiKey(name: string, scope: 'full' | 'inference-only'): void;
  revokeApiKey(id: string): void;
  createDemoToken(label: string, maxQuota: number): DemoTokenRecord;
  revokeDemoToken(id: string): void;

  // Simulation Lab helpers
  triggerScenario(scenario: SimScenarioId): void;
}
