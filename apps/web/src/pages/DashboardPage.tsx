import {
  ChevronRight,
  Cpu,
  Flame,
  Gamepad2,
  HardDrive,
  MemoryStick,
  ShieldAlert,
  Thermometer,
  Trash2,
} from 'lucide-react';
import React, { useState } from 'react';
import { TelemetryChart } from '../components/shared/TelemetryChart';
import { VramBar } from '../components/shared/VramBar';
import { useStudio } from '../store/useStudioStore';

export const DashboardPage: React.FC = () => {
  const { state, theme, client, setPage, pushToast } = useStudio();
  const { hardware, history, policy } = state;
  const [chartTab, setChartTab] = useState<'temperature' | 'memory'>('temperature');

  const vramSafeLimit = Number((hardware.gpu.vramTotalGb - policy.vramSafetyMarginGb).toFixed(1));
  const loadedAiModels = state.models.filter((m) => m.loaded);

  const gpuTemp = hardware.gpu.tempC.value ?? 0;
  const cpuTemp = hardware.cpu.tempC.value ?? 0;
  const ramTemp = hardware.memory.maxTempC.value;
  const freeSafeVram = Number(Math.max(0, vramSafeLimit - hardware.gpu.vramUsedGb).toFixed(1));

  const vramTight = hardware.gpu.vramUsedGb >= vramSafeLimit - 1.2;
  const vramOver = hardware.gpu.vramUsedGb >= vramSafeLimit;
  const gpuHot = gpuTemp >= policy.gpuTempTripC;
  const gpuWarm = gpuTemp >= policy.gpuTempTripC - 7;

  const handleUnload = (modelId: string, name: string) => {
    client.unloadModel(modelId);
    pushToast({
      tone: 'success',
      title: `已卸载 ${name}`,
      detail: '显存槽位已释放，可用于新任务。',
    });
  };

  const handleUnloadAll = () => {
    const n = client.unloadAllIdleModels();
    pushToast({
      tone: n > 0 ? 'success' : 'info',
      title: n > 0 ? `已释放 ${n} 个空闲模型显存` : '当前没有可释放的空闲模型',
    });
  };

  return (
    <div className="mx-auto max-w-[1220px] px-5 py-9 sm:px-8 sm:py-12 space-y-8">
      {/* Editorial Greeting Header (Reference Screenshot 1 style) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.03em] leading-tight">
            Kun AI Studio
          </h1>
          <p className="mt-1.5 text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
            {hardware.hostName} · {hardware.gpu.name.replace('NVIDIA GeForce ', '')}{' '}
            {hardware.gpu.vramTotalGb}GB + {Math.round(hardware.memory.totalGb)}GB{' '}
            {hardware.memory.type}，防爆门禁实时护航中
          </p>
        </div>

        {/* Right Recessed Filter Pills (like "Most Recent >" / "All Sends >") */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPage('guard')}
            className="btn-tactile inline-flex items-center gap-2 rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium cursor-pointer"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  hardware.guardState.overall === 'blocked'
                    ? 'var(--status-danger-dot)'
                    : hardware.guardState.overall === 'caution'
                      ? 'var(--status-warn-dot)'
                      : 'var(--status-safe-dot)',
              }}
            />
            <span>
              {policy.conflictMode === 'strict-block' ? '严格防爆模式' : '安全串行队列'}
            </span>
            <ChevronRight className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !policy.gameMode;
              client.updatePolicy({ gameMode: next });
              pushToast({
                tone: next ? 'warn' : 'info',
                title: next ? '已开启游戏防打扰模式' : '已关闭防打扰模式',
                detail: next ? '后台重型 GPU 任务已被门禁锁定。' : '后台调度已恢复。',
              });
            }}
            className="btn-tactile inline-flex items-center gap-2 rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium cursor-pointer"
            style={
              policy.gameMode
                ? {
                    backgroundColor: 'var(--status-warn-soft)',
                    color: 'var(--status-warn)',
                    borderColor: 'rgba(217,119,6,0.25)',
                  }
                : undefined
            }
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>{policy.gameMode ? '防打扰：已开启' : '游戏防打扰'}</span>
            <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          </button>
        </div>
      </div>

      {/* Hybrid Compute Routing & OSS Stack Control Strip */}
      <div className="surface-card flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="pill-tray inline-flex items-center gap-0.5">
            {(
              [
                { id: 'auto-hybrid', label: '智能混合' },
                { id: 'cloud-first', label: '云端优先' },
                { id: 'local-only', label: '纯本地隐私' },
              ] as const
            ).map((opt) => {
              const active = state.routing.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    client.updateRouting({ mode: opt.id });
                    pushToast({ tone: 'info', title: `算力路由已切换：${opt.label}` });
                  }}
                  className="rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div
            className="flex flex-wrap items-center gap-3 text-[12px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: state.routing.difyConnected
                    ? 'var(--status-safe-dot)'
                    : 'var(--status-danger-dot)',
                }}
              />
              Dify 编排
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: state.routing.litellmConnected
                    ? 'var(--status-safe-dot)'
                    : 'var(--status-danger-dot)',
                }}
              />
              LiteLLM 网关
            </span>
            <span className="font-mono-num">
              ComfyUI 队列 {state.routing.comfyuiQueueLen}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[12px]">
          <span
            className="surface-panel px-3 py-1.5 font-mono-num"
            style={{ color: 'var(--text-secondary)' }}
          >
            今日云端费用{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              ¥{state.routing.todayCloudCostCny.toFixed(2)}
            </strong>{' '}
            / ¥{state.routing.monthlyBudgetCny}
          </span>
          <button
            type="button"
            onClick={() => setPage('tasks')}
            className="btn-tactile inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12px] font-medium cursor-pointer"
          >
            <span>资产库 ({state.assets.length})</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Subtle Risk Alert Banner when Thermal Trip or Game Mode Active */}
      {(hardware.guardState.thermalTripped || policy.gameMode) && (
        <div
          className="surface-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-5 py-4"
          style={{
            backgroundColor: hardware.guardState.thermalTripped
              ? 'var(--status-danger-soft)'
              : 'var(--status-warn-soft)',
            borderColor: hardware.guardState.thermalTripped
              ? 'rgba(220,38,38,0.2)'
              : 'rgba(217,119,6,0.2)',
          }}
        >
          <div className="flex items-start gap-3">
            {hardware.guardState.thermalTripped ? (
              <Flame className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--status-danger)' }} />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--status-warn)' }} />
            )}
            <div className="text-[13px]">
              <span
                className="font-semibold"
                style={{
                  color: hardware.guardState.thermalTripped
                    ? 'var(--status-danger)'
                    : 'var(--status-warn)',
                }}
              >
                {hardware.guardState.thermalTripped
                  ? '高温熔断保护生效中 · 已禁止启动新重任务'
                  : '游戏防打扰模式已开启 · 后台重型 GPU 任务已拦截'}
              </span>
              <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                {hardware.guardState.thermalTripped
                  ? hardware.guardState.thermalReasons.join(' · ')
                  : '保护你主机前台的帧率与显存稳定性，随时可一键关闭。'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPage('guard')}
            className="btn-primary shrink-0 rounded-[10px] px-3.5 py-1.5 text-[12px] font-medium cursor-pointer"
          >
            管理策略
          </button>
        </div>
      )}

      {/* Signature 1 + 4 Sculpted Hero Grid (Exact Reference Screenshot 1 Rhythm) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Tall Card: Monochrome Sculpted Stacked-Bar Activity */}
        <div className="surface-card p-6 sm:p-7 lg:col-span-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold tracking-tight">显存与算力活动</h2>
              <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                {hardware.gpu.name.replace('NVIDIA GeForce ', '')} · 显存结构与算力负载
              </p>
            </div>
            <span
              className="font-mono-num shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium"
              style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
            >
              安全线 {vramSafeLimit} GB
            </span>
          </div>

          <div className="my-4">
            <TelemetryChart mode="activity" history={history} theme={theme} height={272} />
          </div>

          {/* Centered Monochrome Legend (matches "■ Replies  ■ Opt-Outs  ■ Outbounds") */}
          <div
            className="flex flex-wrap items-center justify-center gap-5 pt-2 text-[11.5px] font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-[3px]"
                style={{ backgroundColor: theme === 'dark' ? '#f3f4f6' : '#111317' }}
              />
              AI 模型显存
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-[3px]"
                style={{ backgroundColor: theme === 'dark' ? '#8c94a3' : '#585c65' }}
              />
              桌面与外部
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-[3px]"
                style={{ backgroundColor: theme === 'dark' ? '#4d5466' : '#cfd2d8' }}
              />
              GPU 活跃度
            </span>
          </div>
        </div>

        {/* Right 2x2 Grid of Glossy Obsidian Orb KPI Cards */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-6">
          {/* KPI 1: VRAM */}
          <div className="surface-card p-6 flex flex-col justify-between min-h-[196px]">
            <div className="icon-orb flex h-10 w-10 items-center justify-center">
              <Cpu className="h-[18px] w-[18px]" />
            </div>

            <div className="mt-6 flex items-center gap-2.5">
              <span className="font-mono-num text-[28px] font-semibold tracking-tight leading-none">
                {hardware.gpu.vramUsedGb.toFixed(1)}G
              </span>
              {vramOver ? (
                <span className="badge-obsidian-alert inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
                  超安全线
                </span>
              ) : vramTight ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{ backgroundColor: 'var(--status-warn-soft)', color: 'var(--status-warn)' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--status-warn-dot)' }} />
                  余 {freeSafeVram}G
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{ backgroundColor: 'var(--status-safe-soft)', color: 'var(--status-safe)' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--status-safe-dot)' }} />
                  余 {freeSafeVram}G
                </span>
              )}
            </div>

            <div className="mt-4">
              <div className="text-[14px] font-semibold">
                显存占用 · {hardware.gpu.vramTotalGb} GB
              </div>
              <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                核心利用 {hardware.gpu.utilizationPct}% · 功耗{' '}
                {hardware.gpu.powerW.value !== null ? `${hardware.gpu.powerW.value}W` : '--'}
              </div>
            </div>
          </div>

          {/* KPI 2: GPU Temp */}
          <div className="surface-card p-6 flex flex-col justify-between min-h-[196px]">
            <div className="icon-orb flex h-10 w-10 items-center justify-center">
              <Thermometer className="h-[18px] w-[18px]" />
            </div>

            <div className="mt-6 flex items-center gap-2.5">
              <span className="font-mono-num text-[28px] font-semibold tracking-tight leading-none">
                {hardware.gpu.tempC.value !== null ? `${gpuTemp.toFixed(0)}°C` : '--'}
              </span>
              {gpuHot ? (
                <span className="badge-obsidian-alert inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
                  熔断拦截
                </span>
              ) : gpuWarm ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{ backgroundColor: 'var(--status-warn-soft)', color: 'var(--status-warn)' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--status-warn-dot)' }} />
                  温升中
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{ backgroundColor: 'var(--status-safe-soft)', color: 'var(--status-safe)' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--status-safe-dot)' }} />
                  健康
                </span>
              )}
            </div>

            <div className="mt-4">
              <div className="text-[14px] font-semibold">
                显卡温度 · {hardware.gpu.name.replace('NVIDIA GeForce ', '')}
              </div>
              <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                热点{' '}
                {hardware.gpu.hotspotTempC.value !== null
                  ? `${hardware.gpu.hotspotTempC.value.toFixed(0)}°C`
                  : '--'}{' '}
                · 风扇 {hardware.gpu.fanRpmPct.value !== null ? `${hardware.gpu.fanRpmPct.value}%` : '--'}
              </div>
            </div>
          </div>

          {/* KPI 3: System Memory & DIMM Temp */}
          <div className="surface-card p-6 flex flex-col justify-between min-h-[196px]">
            <div className="icon-orb flex h-10 w-10 items-center justify-center">
              <MemoryStick className="h-[18px] w-[18px]" />
            </div>

            <div className="mt-6 flex items-center gap-2.5">
              <span className="font-mono-num text-[28px] font-semibold tracking-tight leading-none">
                {hardware.memory.usedGb.toFixed(1)}G
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium font-mono-num"
                style={{
                  backgroundColor:
                    ramTemp !== null && ramTemp >= policy.ramTempTripC
                      ? 'var(--status-danger-soft)'
                      : 'var(--bg-surface-2)',
                  color:
                    ramTemp !== null && ramTemp >= policy.ramTempTripC
                      ? 'var(--status-danger)'
                      : 'var(--text-secondary)',
                }}
              >
                {ramTemp !== null ? `${ramTemp.toFixed(0)}°C` : '无传感器'}
              </span>
            </div>

            <div className="mt-4">
              <div className="text-[14px] font-semibold">
                {hardware.memory.type} 系统内存 · {Math.round(hardware.memory.totalGb)} GB
              </div>
              <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                {hardware.memory.dimms.length > 0 && hardware.memory.dimms[0]?.status === 'ok'
                  ? `DIMM ${hardware.memory.dimms
                      .map((d) => (d.tempC !== null ? `${d.tempC}°` : '--'))
                      .join(' / ')} · Commit ${hardware.memory.commitUsedGb.toFixed(0)}G`
                  : `未接入 SPD 传感器 · Commit ${hardware.memory.commitUsedGb.toFixed(0)}G`}
              </div>
            </div>
          </div>

          {/* KPI 4: CPU & NVMe Disk */}
          <div className="surface-card p-6 flex flex-col justify-between min-h-[196px]">
            <div className="icon-orb flex h-10 w-10 items-center justify-center">
              <HardDrive className="h-[18px] w-[18px]" />
            </div>

            <div className="mt-6 flex items-center gap-2.5">
              {hardware.cpu.tempC.value !== null ? (
                <>
                  <span className="font-mono-num text-[28px] font-semibold tracking-tight leading-none">
                    {cpuTemp.toFixed(0)}°C
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium font-mono-num"
                    style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
                  >
                    CPU {hardware.cpu.utilizationPct}%
                  </span>
                </>
              ) : (
                <>
                  <span className="font-mono-num text-[28px] font-semibold tracking-tight leading-none">
                    {hardware.cpu.utilizationPct}%
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
                  >
                    温度需开 LHM
                  </span>
                </>
              )}
            </div>

            <div className="mt-4">
              <div className="text-[14px] font-semibold">CPU 负载与模型盘</div>
              <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                {hardware.cpu.clockGhz.value !== null
                  ? `${hardware.cpu.clockGhz.value} GHz`
                  : 'LHM 未开启'}{' '}
                · {hardware.disk.mount} 剩余 {Math.round(hardware.disk.freeGb)}G
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Hairline Process Radar + Monochrome Telemetry Curves */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* NVML GPU Process Radar (Clean Hairline Table Style) */}
        <div className="surface-card p-6 lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15.5px] font-semibold tracking-tight">GPU 显存进程雷达（NVML）</h2>
                <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  自动扣减桌面与外部游戏显存，防止 AI 推理抢占崩溃
                </p>
              </div>
              {loadedAiModels.length > 0 && (
                <button
                  type="button"
                  onClick={handleUnloadAll}
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  清空空闲模型
                </button>
              )}
            </div>

            <div className="mt-5">
              <VramBar gpu={hardware.gpu} safeLimitGb={vramSafeLimit} />
            </div>

            <div
              className="mt-5 overflow-hidden rounded-xl"
              style={{ border: '1px solid var(--border-subtle)' }}
            >
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr
                    className="text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-table-head)',
                      color: 'var(--text-tertiary)',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <th className="py-2.5 pl-4 pr-3 font-medium">进程与模型</th>
                    <th className="py-2.5 px-3 font-medium">来源</th>
                    <th className="py-2.5 px-3 font-medium text-right">显存</th>
                    <th className="py-2.5 pl-3 pr-4 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {hardware.gpu.processes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-8 text-center text-[12px]"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        当前无活跃 GPU 进程占用（或主机未接入 NVML 显卡驱动）
                      </td>
                    </tr>
                  ) : (
                    hardware.gpu.processes.map((proc) => (
                      <tr
                        key={`${proc.pid}-${proc.name}`}
                        className="transition-colors hover:bg-[var(--bg-table-hover)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <td className="py-3 pl-4 pr-3">
                          <div className="font-medium truncate max-w-[260px]">{proc.name}</div>
                          <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-tertiary)' }}>
                            PID {proc.pid}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor:
                                proc.source === 'kun-ai'
                                  ? 'var(--status-safe-soft)'
                                  : proc.source === 'external'
                                    ? 'var(--status-warn-soft)'
                                    : 'var(--bg-surface-2)',
                              color:
                                proc.source === 'kun-ai'
                                  ? 'var(--status-safe)'
                                  : proc.source === 'external'
                                    ? 'var(--status-warn)'
                                    : 'var(--text-secondary)',
                            }}
                          >
                            {proc.source === 'kun-ai'
                              ? '托管模型'
                              : proc.source === 'external'
                                ? '外部进程'
                                : '系统桌面'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold">
                          {proc.vramGb.toFixed(2)} GB
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right">
                          {proc.canUnload && proc.modelId ? (
                            <button
                              type="button"
                              onClick={() => handleUnload(proc.modelId!, proc.name)}
                              className="btn-tactile rounded-lg px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                            >
                              卸载
                            </button>
                          ) : (
                            <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                              已扣减
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: Switchable Real-Time Monochrome Curves */}
        <div className="surface-card p-6 lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15.5px] font-semibold tracking-tight">实时趋势曲线</h2>
                <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  1 秒级采样 · 带硬件保护红线
                </p>
              </div>
              <div className="pill-tray inline-flex items-center gap-0.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setChartTab('temperature')}
                  className="rounded-[9px] px-2.5 py-1 font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor: chartTab === 'temperature' ? 'var(--bg-surface)' : 'transparent',
                    color: chartTab === 'temperature' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: chartTab === 'temperature' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  温度
                </button>
                <button
                  type="button"
                  onClick={() => setChartTab('memory')}
                  className="rounded-[9px] px-2.5 py-1 font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor: chartTab === 'memory' ? 'var(--bg-surface)' : 'transparent',
                    color: chartTab === 'memory' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: chartTab === 'memory' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  显存/内存
                </button>
              </div>
            </div>

            <div className="mt-4">
              <TelemetryChart
                mode={chartTab}
                history={history}
                theme={theme}
                gpuTripC={policy.gpuTempTripC}
                vramSafeLimitGb={vramSafeLimit}
                vramTotalGb={hardware.gpu.vramTotalGb}
                ramTotalGb={hardware.memory.totalGb}
                height={235}
              />
            </div>
          </div>

          <div
            className="mt-4 pt-3.5 flex items-center justify-between text-[12px]"
            style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <span>
              {chartTab === 'temperature'
                ? `GPU 熔断 ${policy.gpuTempTripC}°C · CPU ${policy.cpuTempTripC}°C`
                : `安全显存红线 ${vramSafeLimit} GB · ${Math.round(hardware.memory.totalGb)}G 内存预留 ${policy.ramSafetyMarginGb}G`}
            </span>
            <button
              type="button"
              onClick={() => setPage('guard')}
              className="font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              调整阈值 →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
