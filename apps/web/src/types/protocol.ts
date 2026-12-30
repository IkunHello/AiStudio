/**
 * Kun AI Studio v3 — Shared Frontend <-> FastAPI BFF Protocol Contracts
 * Shared across MockServerClient (Simulation) and LiveServerClient (Windows Host BFF).
 */

export type SensorStatus = 'ok' | 'unavailable' | 'unsupported';

export interface SensorValue {
  value: number | null;
  unit: string;
  status: SensorStatus;
  label?: string;
}

export interface DimmSensor {
  slot: string;
  tempC: number | null;
  status: SensorStatus;
}

export interface GpuProcess {
  pid: number;
  name: string;
  vramGb: number;
  source: 'kun-ai' | 'external' | 'system';
  modelId?: string;
  canUnload?: boolean;
}

export interface HardwareSnapshot {
  timestamp: number;
  hostName: string;
  osLabel: string;
  connectionMode: 'simulation' | 'lan' | 'cloud-relay';
  online: boolean;
  adminPrivilege: boolean;

  gpu: {
    name: string;
    vramTotalGb: number;
    vramSystemGb: number;
    vramExternalGb: number;
    vramLoadedModelsGb: number;
    vramReservedTasksGb: number;
    vramUsedGb: number;
    vramFreeGb: number;
    utilizationPct: number;
    tempC: SensorValue;
    hotspotTempC: SensorValue;
    powerW: SensorValue;
    powerLimitW: number;
    fanRpmPct: SensorValue;
    processes: GpuProcess[];
  };

  cpu: {
    name: string;
    utilizationPct: number;
    tempC: SensorValue;
    powerW: SensorValue;
    clockGhz: SensorValue;
  };

  memory: {
    type: 'DDR5' | 'DDR4';
    totalGb: number;
    usedGb: number;
    availableGb: number;
    commitUsedGb: number;
    commitLimitGb: number;
    dimms: DimmSensor[];
    maxTempC: SensorValue;
  };

  disk: {
    mount: string;
    label: string;
    totalGb: number;
    freeGb: number;
    tempC: SensorValue;
  };

  guardState: {
    overall: 'safe' | 'caution' | 'blocked';
    thermalTripped: boolean;
    thermalReasons: string[];
    gameModeActive: boolean;
    activeExclusiveTaskId: string | null;
    activeExclusiveTaskName: string | null;
  };
}

export interface TelemetryPoint {
  time: string;
  timestamp: number;
  gpuTemp: number;
  cpuTemp: number;
  ramTemp: number | null;
  vramUsedGb: number;
  ramUsedGb: number;
  gpuUtil: number;
}

export type ModelCategory = 'text' | 'image' | 'video' | '3d' | '3dgs' | 'audio';
export type EngineType =
  | 'ollama'
  | 'llama.cpp'
  | 'comfyui'
  | 'gsplat'
  | 'dify'
  | 'cloud-api'
  | 'utility';
export type ComputeSource = 'local-4070ti' | 'cloud-api' | 'cloud-comfyui';
export type ComputeRouteMode = 'auto-hybrid' | 'cloud-first' | 'local-only';

export interface ModelProfile {
  id: string;
  name: string;
  family: string;
  category: ModelCategory;
  engine: EngineType;
  computeSource?: ComputeSource;
  costHint?: string;
  quantization: string;
  fitRating: 'optimal' | 'tight' | 'offload-64g';
  fitLabel: string;
  vramBaseGb: number;
  ramBaseGb: number;
  diskSizeGb: number;
  exclusiveGpu: boolean;
  supportsVision?: boolean;
  supportsAudio?: boolean;
  estimatedSpeed: string;
  description: string;
  loaded: boolean;
  installed: boolean;
  lastPeakVramGb?: number;
  lastPeakRamGb?: number;
  lastUsedAt?: number;
}

export interface GuardPolicy {
  vramSafetyMarginGb: number;
  ramSafetyMarginGb: number;
  diskMinFreeGb: number;
  gpuTempTripC: number;
  gpuTempRecoverC: number;
  cpuTempTripC: number;
  cpuTempRecoverC: number;
  ramTempTripC: number;
  ramTempRecoverC: number;
  conflictMode: 'strict-block' | 'safe-queue';
  gameMode: boolean;
  allowExclusiveConcurrency: boolean;
  simulateDdr4NoSensor: boolean;
  autoEvictIdleOllama: boolean;
  allowCloudFallback: boolean;
}

export type BlockCode =
  | 'VRAM_OVERFLOW'
  | 'RAM_OVERFLOW'
  | 'THERMAL_TRIP'
  | 'EXCLUSIVE_GPU_BUSY'
  | 'GAME_MODE_ACTIVE'
  | 'DISK_LOW'
  | 'HOST_OFFLINE';

export interface GuardBlocker {
  code: BlockCode;
  severity: 'block' | 'warn';
  title: string;
  detail: string;
}

export interface GuardSuggestion {
  id: string;
  label: string;
  action:
    | 'unload-model'
    | 'switch-queue'
    | 'disable-game-mode'
    | 'lower-params'
    | 'select-lighter-model'
    | 'fallback-cloud';
  targetModelId?: string;
  freedVramGb?: number;
}

export interface GuardCheckRequest {
  actionType: 'run-task' | 'load-model';
  modelId: string;
  taskCategory?: ModelCategory;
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

export interface GuardCheckResult {
  allowed: boolean;
  willQueue: boolean;
  riskLevel: 'safe' | 'caution' | 'blocked';
  estimatedVramGb: number;
  estimatedRamGb: number;
  currentVramUsedGb: number;
  projectedVramGb: number;
  vramSafeLimitGb: number;
  vramTotalGb: number;
  currentRamUsedGb: number;
  projectedRamGb: number;
  ramSafeLimitGb: number;
  ramTotalGb: number;
  blockers: GuardBlocker[];
  suggestions: GuardSuggestion[];
}

export type TaskStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'blocked'
  | 'cancelled'
  | 'failed';

export type ProceduralAssetPreset =
  | 'architectural-sculpture'
  | 'audio-console'
  | 'studio-lamp'
  | 'courtyard-splat'
  | 'desk-setup-splat';

export interface AssetRecord {
  id: string;
  taskId?: string;
  kind: 'image' | 'video' | 'glb' | '3dgs';
  title: string;
  prompt?: string;
  modelName: string;
  computeSource: ComputeSource;
  thumbnailUrl?: string;
  previewUrl?: string;
  rawExportUrl?: string;
  proceduralPreset?: ProceduralAssetPreset;
  ue5ExportReady: boolean;
  metrics: {
    fileSizeMb: number;
    durationSec?: number;
    polyCount?: number;
    splatCount?: number;
    peakVramGb?: number;
    costCny?: number;
    resolution?: string;
  };
  createdAt: number;
}

export interface TaskArtifact {
  id: string;
  kind: 'text' | 'image' | 'video' | 'glb' | '3dgs';
  title: string;
  previewText?: string;
  previewDataUrl?: string;
  assetId?: string;
  meta: Record<string, string | number>;
  createdAt: number;
}

export interface TaskRecord {
  id: string;
  title: string;
  category: ModelCategory;
  modelId: string;
  modelName: string;
  computeSource?: ComputeSource;
  prompt: string;
  status: TaskStatus;
  progressPct: number;
  stepLabel: string;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  estimatedVramGb: number;
  estimatedRamGb: number;
  peakVramGb?: number;
  peakRamGb?: number;
  speedMetric?: string;
  blockReason?: string;
  params: Record<string, string | number>;
  artifact?: TaskArtifact;
}

export interface WorkflowStep {
  id: string;
  label: string;
  engine: string;
  status: 'running' | 'done' | 'error';
  durationMs?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  modelName?: string;
  routeSource?: ComputeSource;
  voiceInput?: boolean;
  workflowSteps?: WorkflowStep[];
  linkedAssetId?: string;
  createdAt: number;
  streaming?: boolean;
  metrics?: {
    ttftMs: number;
    tokensPerSec: number;
    vramUsedGb: number;
    costCny?: number;
  };
}

export interface RoutingState {
  mode: ComputeRouteMode;
  heavyMediaCloudFallback: boolean;
  todayCloudCostCny: number;
  monthlyBudgetCny: number;
  difyConnected: boolean;
  litellmConnected: boolean;
  comfyuiQueueLen: number;
}

export interface DemoTokenRecord {
  id: string;
  label: string;
  url: string;
  expiresAt: string;
  remainingQuota: number;
  maxQuota: number;
}

export interface ServerConnectionConfig {
  mode: 'simulation' | 'lan' | 'cloud-relay';
  lanEndpoint: string;
  cloudRelayUrl: string;
  tailscaleUrl: string;
  cloudflareTunnelUrl: string;
  difyEndpoint: string;
  litellmEndpoint: string;
  hostToken: string;
  apiKeys: {
    id: string;
    name: string;
    prefix: string;
    createdAt: string;
    lastUsed: string;
    scope: 'full' | 'inference-only';
  }[];
  demoTokens: DemoTokenRecord[];
}

export type SimScenarioId =
  | 'idle-healthy'
  | 'launch-aaa-game'
  | 'gpu-overheat'
  | 'run-heavy-llm'
  | 'run-video-offload';
