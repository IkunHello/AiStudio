import type {
  GuardBlocker,
  GuardCheckRequest,
  GuardCheckResult,
  GuardPolicy,
  GuardSuggestion,
  HardwareSnapshot,
  ModelProfile,
} from '../types/protocol';

/**
 * Computes additional VRAM & RAM overhead based on task parameters
 * (context length, image resolution, video duration, 3D octree, 3DGS frame count).
 */
export function estimateTaskCost(
  model: ModelProfile,
  params?: GuardCheckRequest['params']
): { vramGb: number; ramGb: number } {
  if (model.computeSource === 'cloud-api' || model.computeSource === 'cloud-comfyui') {
    return { vramGb: 0, ramGb: 0 };
  }

  let vram = model.vramBaseGb;
  let ram = model.ramBaseGb;

  if (model.category === 'text' && params?.contextLength) {
    if (params.contextLength >= 32768) {
      vram += 1.6;
      ram += 0.8;
    } else if (params.contextLength >= 16384) {
      vram += 0.8;
      ram += 0.4;
    }
  }

  if (model.category === 'image' && params?.resolution) {
    if (params.resolution === '1536x1536') {
      vram += 1.5;
      ram += 2.0;
    } else if (params.resolution === '1280x1280') {
      vram += 0.7;
      ram += 1.0;
    }
  }

  if (model.category === 'video' && params?.durationSec) {
    if (params.durationSec >= 8) {
      vram += 1.1;
      ram += 6.5;
    } else if (params.durationSec >= 5) {
      vram += 0.4;
      ram += 2.0;
    }
  }

  if (model.category === '3d' && params?.octreeRes) {
    if (params.octreeRes >= 384) {
      vram += 1.2;
      ram += 4.5;
    } else if (params.octreeRes >= 256) {
      vram += 0.3;
      ram += 1.5;
    }
  }

  if (model.category === '3dgs' && params?.splatFrames) {
    if (params.splatFrames >= 160) {
      vram += 1.6;
      ram += 6.0;
    } else if (params.splatFrames >= 120) {
      vram += 0.7;
      ram += 2.5;
    }
  }

  return {
    vramGb: Number(vram.toFixed(2)),
    ramGb: Number(ram.toFixed(2)),
  };
}

/**
 * Deterministic Pre-Flight Resource Guard Evaluator.
 * Strictly blocks any local GPU action that risks VRAM OOM, RAM exhaustion,
 * thermal overload, or exclusive GPU collision — and offers 1-click recovery
 * including unloading idle Ollama models or falling back to Cloud APIs.
 */
export function evaluateGuardCheck(
  req: GuardCheckRequest,
  hardware: HardwareSnapshot,
  policy: GuardPolicy,
  models: ModelProfile[]
): GuardCheckResult {
  const model = models.find((m) => m.id === req.modelId);
  const blockers: GuardBlocker[] = [];
  const suggestions: GuardSuggestion[] = [];

  const vramTotalGb = hardware.gpu.vramTotalGb;
  const vramSafeLimitGb = Number(
    Math.max(1, vramTotalGb - policy.vramSafetyMarginGb).toFixed(2)
  );
  const ramTotalGb = hardware.memory.totalGb;
  const ramSafeLimitGb = Number(
    Math.max(8, ramTotalGb - policy.ramSafetyMarginGb).toFixed(2)
  );

  if (!model) {
    return {
      allowed: false,
      willQueue: false,
      riskLevel: 'blocked',
      estimatedVramGb: 0,
      estimatedRamGb: 0,
      currentVramUsedGb: hardware.gpu.vramUsedGb,
      projectedVramGb: hardware.gpu.vramUsedGb,
      vramSafeLimitGb,
      vramTotalGb,
      currentRamUsedGb: hardware.memory.usedGb,
      projectedRamGb: hardware.memory.usedGb,
      ramSafeLimitGb,
      ramTotalGb,
      blockers: [
        {
          code: 'HOST_OFFLINE',
          severity: 'block',
          title: '未找到模型配置',
          detail: '所选模型不存在于当前节点目录。',
        },
      ],
      suggestions: [],
    };
  }

  const isCloudModel =
    model.computeSource === 'cloud-api' || model.computeSource === 'cloud-comfyui';

  // Cloud-routed models consume 0 local VRAM/RAM and bypass local GPU thermal/game/VRAM locks
  if (isCloudModel) {
    return {
      allowed: true,
      willQueue: false,
      riskLevel: 'safe',
      estimatedVramGb: 0,
      estimatedRamGb: 0,
      currentVramUsedGb: hardware.gpu.vramUsedGb,
      projectedVramGb: hardware.gpu.vramUsedGb,
      vramSafeLimitGb,
      vramTotalGb,
      currentRamUsedGb: hardware.memory.usedGb,
      projectedRamGb: hardware.memory.usedGb,
      ramSafeLimitGb,
      ramTotalGb,
      blockers: [],
      suggestions: [],
    };
  }

  if (!hardware.online) {
    blockers.push({
      code: 'HOST_OFFLINE',
      severity: 'block',
      title: '算力主机离线',
      detail: '无法连接到 Windows 主机，请检查主机开机状态或 Tailscale / Cloudflare 隧道连接。',
    });
  }

  const rawCost = estimateTaskCost(model, req.params);
  const incrementalVramGb =
    rawCost.vramGb === 0
      ? 0
      : model.loaded
        ? Number(Math.max(0.3, rawCost.vramGb - model.vramBaseGb + 0.35).toFixed(2))
        : rawCost.vramGb;
  const incrementalRamGb =
    rawCost.ramGb === 0
      ? 0
      : model.loaded
        ? Number(Math.max(0.2, rawCost.ramGb - model.ramBaseGb + 0.3).toFixed(2))
        : rawCost.ramGb;

  const currentVramUsedGb = hardware.gpu.vramUsedGb;
  const projectedVramGb = Number((currentVramUsedGb + incrementalVramGb).toFixed(2));
  const currentRamUsedGb = hardware.memory.usedGb;
  const projectedRamGb = Number((currentRamUsedGb + incrementalRamGb).toFixed(2));

  // 1. Game Mode / Focus Shield
  if (policy.gameMode && model.exclusiveGpu) {
    blockers.push({
      code: 'GAME_MODE_ACTIVE',
      severity: 'block',
      title: '游戏 / 专注防打扰模式已开启',
      detail: '当前已屏蔽所有后台重型 GPU 任务，避免抢占主机前台显卡资源。',
    });
    suggestions.push({
      id: 'disable-game-mode',
      label: '关闭防打扰模式',
      action: 'disable-game-mode',
    });
  }

  // 2. Thermal Trip Guard
  if (hardware.guardState.thermalTripped && model.vramBaseGb > 0) {
    blockers.push({
      code: 'THERMAL_TRIP',
      severity: 'block',
      title: '硬件高温保护已触发',
      detail: `${hardware.guardState.thermalReasons.join('；')}。需冷却至恢复阈值后自动解除。`,
    });
  }

  // 3. Exclusive GPU Running Check
  const isBusyWithExclusive =
    req.actionType === 'run-task' &&
    Boolean(hardware.guardState.activeExclusiveTaskId) &&
    !policy.allowExclusiveConcurrency &&
    model.exclusiveGpu;

  let willQueue = false;
  if (isBusyWithExclusive) {
    if (policy.conflictMode === 'safe-queue') {
      willQueue = true;
    } else {
      blockers.push({
        code: 'EXCLUSIVE_GPU_BUSY',
        severity: 'block',
        title: '显卡正被重型任务独占',
        detail: `主机正在执行「${hardware.guardState.activeExclusiveTaskName}」，为防止显存冲突与算力抢占，严格模式下禁止并发启动新重任务。`,
      });
      suggestions.push({
        id: 'switch-queue',
        label: '切换为安全串行排队模式',
        action: 'switch-queue',
      });
    }
  }

  // 4. VRAM Overflow Check
  const vramBaselineForCheck = willQueue
    ? Number((hardware.gpu.vramSystemGb + hardware.gpu.vramExternalGb).toFixed(2))
    : currentVramUsedGb;

  const vramCheckTotal = willQueue
    ? Number((vramBaselineForCheck + rawCost.vramGb).toFixed(2))
    : projectedVramGb;

  if (incrementalVramGb > 0 && vramCheckTotal > vramSafeLimitGb) {
    const overflowGb = Number((vramCheckTotal - vramSafeLimitGb).toFixed(2));
    const extHint =
      hardware.gpu.vramExternalGb > 0.5
        ? `（含外部进程占用 ${hardware.gpu.vramExternalGb.toFixed(1)} GB）`
        : '';

    blockers.push({
      code: 'VRAM_OVERFLOW',
      severity: 'block',
      title: '显存溢出风险（禁止执行）',
      detail: `当前已用 ${currentVramUsedGb.toFixed(1)} GB${extHint}，叠加本操作预计达 ${vramCheckTotal.toFixed(1)} GB，超出安全上限 ${vramSafeLimitGb.toFixed(1)} GB（超出 ${overflowGb.toFixed(1)} GB）。`,
    });

    const unloadable = models.filter(
      (m) =>
        m.loaded &&
        m.id !== model.id &&
        m.vramBaseGb > 0 &&
        m.computeSource !== 'cloud-api' &&
        m.computeSource !== 'cloud-comfyui'
    );
    for (const m of unloadable) {
      suggestions.push({
        id: `unload-${m.id}`,
        label: `卸载驻留模型 ${m.name}（释放 ${m.vramBaseGb.toFixed(1)} GB）`,
        action: 'unload-model',
        targetModelId: m.id,
        freedVramGb: m.vramBaseGb,
      });
    }

    const lighter = models.find(
      (m) =>
        m.category === model.category &&
        m.id !== model.id &&
        m.computeSource === 'local-4070ti' &&
        m.vramBaseGb < model.vramBaseGb - 1.0
    );
    if (lighter) {
      suggestions.push({
        id: `lighter-${lighter.id}`,
        label: `改用更轻量的 ${lighter.name}（约 ${lighter.vramBaseGb.toFixed(1)} GB）`,
        action: 'select-lighter-model',
        targetModelId: lighter.id,
      });
    }
  }

  // 5. System RAM Overflow Check
  if (incrementalRamGb > 0 && projectedRamGb > ramSafeLimitGb) {
    blockers.push({
      code: 'RAM_OVERFLOW',
      severity: 'block',
      title: '系统内存不足风险',
      detail: `预计总内存占用 ${projectedRamGb.toFixed(1)} GB，超出安全上限 ${ramSafeLimitGb.toFixed(1)} GB（已预留 ${policy.ramSafetyMarginGb} GB 系统余量）。`,
    });
  }

  // 6. Disk Free Space Check
  if (
    hardware.disk.freeGb < policy.diskMinFreeGb &&
    (model.category === 'video' ||
      model.category === 'image' ||
      model.category === '3d' ||
      model.category === '3dgs')
  ) {
    blockers.push({
      code: 'DISK_LOW',
      severity: 'block',
      title: '模型与作品盘空间不足',
      detail: `当前剩余 ${hardware.disk.freeGb.toFixed(0)} GB，低于安全红线 ${policy.diskMinFreeGb} GB。`,
    });
  }

  // 7. Cloud Fallback Suggestion whenever local GPU is blocked
  if (blockers.length > 0 && policy.allowCloudFallback && req.actionType === 'run-task') {
    const cloudAlt = models.find(
      (m) =>
        m.category === model.category &&
        (m.computeSource === 'cloud-api' || m.computeSource === 'cloud-comfyui')
    );
    if (cloudAlt) {
      suggestions.push({
        id: `cloud-${cloudAlt.id}`,
        label: `一键切云端兜底：${cloudAlt.name}（0 本地显存）`,
        action: 'fallback-cloud',
        targetModelId: cloudAlt.id,
      });
    }
  }

  const allowed = blockers.length === 0;
  let riskLevel: 'safe' | 'caution' | 'blocked' = 'safe';
  if (!allowed) {
    riskLevel = 'blocked';
  } else if (
    willQueue ||
    (incrementalVramGb > 0 && projectedVramGb > vramSafeLimitGb - 1.0) ||
    (hardware.gpu.tempC.value !== null &&
      hardware.gpu.tempC.value >= policy.gpuTempTripC - 6)
  ) {
    riskLevel = 'caution';
  }

  return {
    allowed,
    willQueue,
    riskLevel,
    estimatedVramGb: incrementalVramGb,
    estimatedRamGb: incrementalRamGb,
    currentVramUsedGb,
    projectedVramGb,
    vramSafeLimitGb,
    vramTotalGb,
    currentRamUsedGb,
    projectedRamGb,
    ramSafeLimitGb,
    ramTotalGb,
    blockers,
    suggestions,
  };
}
