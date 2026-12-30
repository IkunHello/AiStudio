from typing import Any


DEFAULT_GUARD_POLICY: dict[str, Any] = {
    "vramSafetyMarginGb": 1.0,
    "ramSafetyMarginGb": 6.0,
    "diskMinFreeGb": 20.0,
    "gpuTempTripC": 83.0,
    "gpuTempRecoverC": 75.0,
    "cpuTempTripC": 90.0,
    "cpuTempRecoverC": 80.0,
    "ramTempTripC": 60.0,
    "ramTempRecoverC": 52.0,
    "conflictMode": "strict-block",
    "gameMode": False,
    "allowExclusiveConcurrency": False,
    "simulateDdr4NoSensor": False,
    "autoEvictIdleOllama": True,
    "allowCloudFallback": True,
}


def evaluate_server_guard(
    req: dict[str, Any],
    hardware: dict[str, Any],
    policy: dict[str, Any],
    models: list[dict[str, Any]],
) -> dict[str, Any]:
    """Authoritative server-side Resource Guard (parity with frontend guardEngine.ts)."""
    model = next((m for m in models if m["id"] == req.get("modelId")), None)
    vram_total = float(hardware["gpu"]["vramTotalGb"])
    vram_safe = round(max(1.0, vram_total - float(policy["vramSafetyMarginGb"])), 2)
    ram_total = float(hardware["memory"]["totalGb"])
    ram_safe = round(max(8.0, ram_total - float(policy["ramSafetyMarginGb"])), 2)

    current_vram = float(hardware["gpu"]["vramUsedGb"])
    current_ram = float(hardware["memory"]["usedGb"])

    if not model:
        return {
            "allowed": False,
            "willQueue": False,
            "riskLevel": "blocked",
            "estimatedVramGb": 0.0,
            "estimatedRamGb": 0.0,
            "currentVramUsedGb": current_vram,
            "projectedVramGb": current_vram,
            "vramSafeLimitGb": vram_safe,
            "vramTotalGb": vram_total,
            "currentRamUsedGb": current_ram,
            "projectedRamGb": current_ram,
            "ramSafeLimitGb": ram_safe,
            "ramTotalGb": ram_total,
            "blockers": [
                {
                    "code": "HOST_OFFLINE",
                    "severity": "block",
                    "title": "未找到模型配置",
                    "detail": f"模型 {req.get('modelId')} 不存在于服务端目录。",
                }
            ],
            "suggestions": [],
        }

    is_cloud = model.get("computeSource") in ("cloud-api", "cloud-comfyui")
    if is_cloud:
        return {
            "allowed": True,
            "willQueue": False,
            "riskLevel": "safe",
            "estimatedVramGb": 0.0,
            "estimatedRamGb": 0.0,
            "currentVramUsedGb": current_vram,
            "projectedVramGb": current_vram,
            "vramSafeLimitGb": vram_safe,
            "vramTotalGb": vram_total,
            "currentRamUsedGb": current_ram,
            "projectedRamGb": current_ram,
            "ramSafeLimitGb": ram_safe,
            "ramTotalGb": ram_total,
            "blockers": [],
            "suggestions": [],
        }

    est_vram = float(model.get("vramBaseGb", 0.0))
    est_ram = float(model.get("ramBaseGb", 0.0))
    projected_vram = round(current_vram + est_vram, 2)
    projected_ram = round(current_ram + est_ram, 2)

    blockers: list[dict[str, Any]] = []
    suggestions: list[dict[str, Any]] = []
    will_queue = False

    if policy.get("gameMode") and model.get("exclusiveGpu"):
        blockers.append(
            {
                "code": "GAME_MODE_ACTIVE",
                "severity": "block",
                "title": "游戏 / 专注防打扰模式已开启",
                "detail": "当前已屏蔽所有后台重型 GPU 任务。",
            }
        )
        suggestions.append({"id": "disable-game-mode", "label": "关闭防打扰模式", "action": "disable-game-mode"})

    if hardware["guardState"]["thermalTripped"] and est_vram > 0:
        blockers.append(
            {
                "code": "THERMAL_TRIP",
                "severity": "block",
                "title": "硬件高温保护已触发",
                "detail": "GPU 或系统温度超过熔断阈值，需冷却至恢复线。",
            }
        )

    if (
        req.get("actionType") == "run-task"
        and hardware["guardState"]["activeExclusiveTaskId"]
        and not policy.get("allowExclusiveConcurrency")
        and model.get("exclusiveGpu")
    ):
        if policy.get("conflictMode") == "safe-queue":
            will_queue = True
        else:
            blockers.append(
                {
                    "code": "EXCLUSIVE_GPU_BUSY",
                    "severity": "block",
                    "title": "显卡正被重型任务独占",
                    "detail": f"当前正在执行 {hardware['guardState']['activeExclusiveTaskName']}。",
                }
            )
            suggestions.append(
                {"id": "switch-queue", "label": "切换为安全串行排队模式", "action": "switch-queue"}
            )

    if est_vram > 0 and not will_queue and projected_vram > vram_safe:
        blockers.append(
            {
                "code": "VRAM_OVERFLOW",
                "severity": "block",
                "title": "显存溢出风险（禁止执行）",
                "detail": f"当前已用 {current_vram} GB，叠加预计 {projected_vram} GB > 安全上限 {vram_safe} GB。",
            }
        )

    if blockers and policy.get("allowCloudFallback"):
        cloud_alt = next(
            (
                m
                for m in models
                if m["category"] == model["category"]
                and m.get("computeSource") in ("cloud-api", "cloud-comfyui")
            ),
            None,
        )
        if cloud_alt:
            suggestions.append(
                {
                    "id": f"cloud-{cloud_alt['id']}",
                    "label": f"一键切云端兜底：{cloud_alt['name']}（0 本地显存）",
                    "action": "fallback-cloud",
                    "targetModelId": cloud_alt["id"],
                }
            )

    allowed = len(blockers) == 0
    risk = "blocked" if not allowed else ("caution" if will_queue or projected_vram > vram_safe - 1.0 else "safe")

    return {
        "allowed": allowed,
        "willQueue": will_queue,
        "riskLevel": risk,
        "estimatedVramGb": est_vram,
        "estimatedRamGb": est_ram,
        "currentVramUsedGb": current_vram,
        "projectedVramGb": projected_vram,
        "vramSafeLimitGb": vram_safe,
        "vramTotalGb": vram_total,
        "currentRamUsedGb": current_ram,
        "projectedRamGb": projected_ram,
        "ramSafeLimitGb": ram_safe,
        "ramTotalGb": ram_total,
        "blockers": blockers,
        "suggestions": suggestions,
    }
