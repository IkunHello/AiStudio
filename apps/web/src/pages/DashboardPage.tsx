import {
  ArrowRight,
  Cpu,
  Flame,
  Gamepad2,
  HardDrive,
  MemoryStick,
  ShieldAlert,
  ShieldCheck,
  Thermometer,
  Trash2,
  Zap,
} from 'lucide-react';
import React from 'react';
import { TelemetryChart } from '../components/shared/TelemetryChart';
import { VramBar } from '../components/shared/VramBar';
import { useStudio } from '../store/useStudioStore';

export const DashboardPage: React.FC = () => {
  const { state, theme, client, setPage, pushToast } = useStudio();
  const { hardware, history, policy, tasks } = state;

  const vramSafeLimit = Number((hardware.gpu.vramTotalGb - policy.vramSafetyMarginGb).toFixed(1));
  const runningTasks = tasks.filter((t) => t.status === 'running');
  const loadedAiModels = state.models.filter((m) => m.loaded);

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

  const gpuTemp = hardware.gpu.tempC.value ?? 0;
  const cpuTemp = hardware.cpu.tempC.value ?? 0;
  const ramTemp = hardware.memory.maxTempC.value;

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            <span>{hardware.osLabel}</span>
            <span>·</span>
            <span className="font-mono-num">1s 实时遥测</span>
          </div>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight">主机硬件与算力护航</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const next = !policy.gameMode;
              client.updatePolicy({ gameMode: next });
              pushToast({
                tone: next ? 'warn' : 'info',
                title: next ? '已开启游戏 / 专注防打扰模式' : '已关闭防打扰模式',
                detail: next ? '所有后台重型 GPU 任务将被门禁自动拦截。' : '后台 AI 任务调度已恢复。',
              });
            }}
            className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-medium transition-all cursor-pointer"
            style={{
              backgroundColor: policy.gameMode ? 'var(--status-warn-soft)' : 'var(--bg-surface)',
              border: `1px solid ${policy.gameMode ? 'rgba(251,191,36,0.35)' : 'var(--border-subtle)'}`,
              color: policy.gameMode ? 'var(--status-warn)' : 'var(--text-secondary)',
            }}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>{policy.gameMode ? '防打扰模式：已开启' : '游戏防打扰'}</span>
          </button>

          <button
            type="button"
            onClick={() => setPage('workbench')}
            className="btn-primary inline-flex items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-medium cursor-pointer"
          >
            <span>进入 AI 工作台</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Thermal or Guard Alert Banner (only visible when risk tripped) */}
      {(hardware.guardState.thermalTripped || policy.gameMode) && (
        <div
          className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl px-4 py-3.5"
          style={{
            backgroundColor: hardware.guardState.thermalTripped
              ? 'var(--status-danger-soft)'
              : 'var(--status-warn-soft)',
            border: `1px solid ${
              hardware.guardState.thermalTripped ? 'rgba(248,113,113,0.3)' : 'rgba(251,191,36,0.3)'
            }`,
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
                  ? '高温熔断保护已激活 · 暂停所有新重任务'
                  : '专注防打扰模式生效中 · 后台重任务已锁定'}
              </span>
              <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                {hardware.guardState.thermalTripped
                  ? hardware.guardState.thermalReasons.join(' · ')
                  : '你当前正在主机前台使用显卡，系统不会在后台偷偷拉起生图或大模型。'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPage('guard')}
            className="shrink-0 rounded-full px-3 py-1.5 text-[12px] font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
            }}
          >
            查看门禁策略
          </button>
        </div>
      )}

      {/* 4 Hero Sensor Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: RTX 4070 Ti GPU */}
        <div className="surface-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              RTX 4070 Ti 显存与温度
            </span>
            <span
              className="font-mono-num rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor:
                  gpuTemp >= policy.gpuTempTripC
                    ? 'var(--status-danger-soft)'
                    : gpuTemp >= policy.gpuTempTripC - 7
                      ? 'var(--status-warn-soft)'
                      : 'var(--bg-surface-2)',
                color:
                  gpuTemp >= policy.gpuTempTripC
                    ? 'var(--status-danger)'
                    : gpuTemp >= policy.gpuTempTripC - 7
                      ? 'var(--status-warn)'
                      : 'var(--text-primary)',
              }}
            >
              {gpuTemp.toFixed(1)}°C
            </span>
          </div>

          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="font-mono-num text-[30px] font-semibold tracking-tight">
              {hardware.gpu.vramUsedGb.toFixed(1)}
            </span>
            <span className="font-mono-num text-[14px]" style={{ color: 'var(--text-tertiary)' }}>
              / {hardware.gpu.vramTotalGb.toFixed(0)} GB
            </span>
          </div>

          <div className="mt-3">
            <VramBar gpu={hardware.gpu} safeLimitGb={vramSafeLimit} compact />
          </div>

          <div
            className="mt-4 grid grid-cols-3 gap-2 pt-3 text-[11px] font-mono-num"
            style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <div>
              <div style={{ color: 'var(--text-tertiary)' }}>核心占用</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {hardware.gpu.utilizationPct}%
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-tertiary)' }}>热点温度</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {hardware.gpu.hotspotTempC.value?.toFixed(0)}°C
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-tertiary)' }}>实时功耗</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {hardware.gpu.powerW.value}W
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: 64 GB System Memory & DIMM Temp */}
        <div className="surface-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              <MemoryStick className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
              {hardware.memory.type} 系统内存
            </span>
            <span
              className="font-mono-num rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor:
                  ramTemp === null
                    ? 'var(--bg-surface-2)'
                    : ramTemp >= policy.ramTempTripC
                      ? 'var(--status-danger-soft)'
                      : 'var(--bg-surface-2)',
                color:
                  ramTemp === null
                    ? 'var(--text-tertiary)'
                    : ramTemp >= policy.ramTempTripC
                      ? 'var(--status-danger)'
                      : 'var(--text-primary)',
              }}
            >
              {ramTemp !== null ? `${ramTemp.toFixed(1)}°C` : '无传感器'}
            </span>
          </div>

          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="font-mono-num text-[30px] font-semibold tracking-tight">
              {hardware.memory.usedGb.toFixed(1)}
            </span>
            <span className="font-mono-num text-[14px]" style={{ color: 'var(--text-tertiary)' }}>
              / {hardware.memory.totalGb} GB
            </span>
          </div>

          <div
            className="mt-3 h-2 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--bg-surface-2)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${(hardware.memory.usedGb / hardware.memory.totalGb) * 100}%`,
                backgroundColor: 'var(--status-safe)',
              }}
            />
          </div>

          <div
            className="mt-4 flex items-center justify-between pt-3 text-[11px] font-mono-num"
            style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <div>
              <div style={{ color: 'var(--text-tertiary)' }}>提交内存</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {hardware.memory.commitUsedGb.toFixed(0)}/{hardware.memory.commitLimitGb}G
              </div>
            </div>
            <div className="text-right">
              <div style={{ color: 'var(--text-tertiary)' }}>DIMM 温度</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {hardware.memory.dimms[0].status === 'ok'
                  ? `${hardware.memory.dimms[0].tempC}° / ${hardware.memory.dimms[1].tempC}°`
                  : '硬件不支持'}
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: CPU Temperature & Load */}
        <div className="surface-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
              CPU 封装传感器
            </span>
            <span
              className="font-mono-num rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor:
                  cpuTemp >= policy.cpuTempTripC
                    ? 'var(--status-danger-soft)'
                    : 'var(--bg-surface-2)',
                color:
                  cpuTemp >= policy.cpuTempTripC ? 'var(--status-danger)' : 'var(--text-primary)',
              }}
            >
              {cpuTemp.toFixed(1)}°C
            </span>
          </div>

          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="font-mono-num text-[30px] font-semibold tracking-tight">
              {hardware.cpu.utilizationPct}
            </span>
            <span className="font-mono-num text-[14px]" style={{ color: 'var(--text-tertiary)' }}>
              % 占用
            </span>
          </div>

          <div
            className="mt-3 h-2 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--bg-surface-2)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${hardware.cpu.utilizationPct}%`,
                backgroundColor: '#a78bfa',
              }}
            />
          </div>

          <div
            className="mt-4 grid grid-cols-3 gap-2 pt-3 text-[11px] font-mono-num"
            style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <div>
              <div style={{ color: 'var(--text-tertiary)' }}>实时主频</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {hardware.cpu.clockGhz.value} GHz
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-tertiary)' }}>封装功耗</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {hardware.cpu.powerW.value}W
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-tertiary)' }}>温度红线</div>
              <div className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {policy.cpuTempTripC}°C
              </div>
            </div>
          </div>
        </div>

        {/* Card 4: Resource Guard & Model Disk */}
        <div className="surface-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              <ShieldCheck className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
              防爆门禁与存储
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor:
                  hardware.guardState.overall === 'blocked'
                    ? 'var(--status-danger-soft)'
                    : hardware.guardState.overall === 'caution'
                      ? 'var(--status-warn-soft)'
                      : 'var(--status-safe-soft)',
                color:
                  hardware.guardState.overall === 'blocked'
                    ? 'var(--status-danger)'
                    : hardware.guardState.overall === 'caution'
                      ? 'var(--status-warn)'
                      : 'var(--status-safe)',
              }}
            >
              {hardware.guardState.overall === 'blocked'
                ? '拦截中'
                : hardware.guardState.overall === 'caution'
                  ? '高负载'
                  : '安全'}
            </span>
          </div>

          <div className="mt-4">
            <div className="text-[16px] font-semibold">
              {policy.conflictMode === 'strict-block' ? '严格禁止溢出' : '安全串行排队'}
            </div>
            <p className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {runningTasks.length > 0
                ? `正在运行：${runningTasks[0].title}`
                : `可用安全显存 ${Math.max(0, vramSafeLimit - hardware.gpu.vramUsedGb).toFixed(1)} GB`}
            </p>
          </div>

          <div
            className="mt-4 flex items-center justify-between pt-3 text-[11px] font-mono-num"
            style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
              {hardware.disk.mount} 剩余 {hardware.disk.freeGb}G
            </span>
            <span>SSD {hardware.disk.tempC.value}°C</span>
          </div>
        </div>
      </div>

      {/* Middle Row: Real-Time Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="surface-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-[14.5px] font-semibold">温度实时监控曲线</h2>
              <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                GPU 核心 · CPU 封装 · {hardware.memory.type} 内存条 SPD（带熔断警戒线）
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#60a5fa]" /> GPU
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#a78bfa]" /> CPU
              </span>
              {hardware.memory.maxTempC.status === 'ok' && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#34d399]" /> 内存
                </span>
              )}
            </div>
          </div>
          <TelemetryChart
            mode="temperature"
            history={history}
            theme={theme}
            gpuTripC={policy.gpuTempTripC}
          />
        </div>

        <div className="surface-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-[14.5px] font-semibold">显存 (12G) 与内存 (64G) 曲线</h2>
              <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                实时监测大模型驻留与 64GB CPU Offload 波动
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#60a5fa]" /> 显存 12G
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#34d399]" /> 内存 64G
              </span>
            </div>
          </div>
          <TelemetryChart
            mode="memory"
            history={history}
            theme={theme}
            vramSafeLimitGb={vramSafeLimit}
          />
        </div>
      </div>

      {/* Bottom Row: Detailed VRAM Radar & Process Inspector */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* VRAM Allocation & Process Radar */}
        <div className="surface-card p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14.5px] font-semibold">GPU 显存占用雷达（NVML 进程级）</h2>
              <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                自动识别桌面、外部游戏与本平台驻留模型，防止显存撞车
              </p>
            </div>
            {loadedAiModels.length > 0 && (
              <button
                type="button"
                onClick={handleUnloadAll}
                className="btn-ghost inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                style={{ border: '1px solid var(--border-subtle)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                一键释放空闲模型
              </button>
            )}
          </div>

          <div className="mt-4">
            <VramBar gpu={hardware.gpu} safeLimitGb={vramSafeLimit} />
          </div>

          <div className="mt-5 divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {hardware.gpu.processes.map((proc) => (
              <div
                key={`${proc.pid}-${proc.name}`}
                className="flex items-center justify-between gap-3 py-2.5 text-[12.5px]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        proc.source === 'kun-ai'
                          ? 'var(--vram-loaded)'
                          : proc.source === 'external'
                            ? 'var(--vram-external)'
                            : 'var(--vram-system)',
                    }}
                  />
                  <div className="min-w-0">
                    <div className="truncate font-medium">{proc.name}</div>
                    <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-tertiary)' }}>
                      PID {proc.pid} ·{' '}
                      {proc.source === 'kun-ai'
                        ? '本平台托管模型'
                        : proc.source === 'external'
                          ? 'Windows 外部进程（门禁已扣减）'
                          : 'Windows 系统桌面'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono-num text-[13px] font-semibold">
                    {proc.vramGb.toFixed(2)} GB
                  </span>
                  {proc.canUnload && proc.modelId ? (
                    <button
                      type="button"
                      onClick={() => handleUnload(proc.modelId!, proc.name)}
                      className="rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      卸载
                    </button>
                  ) : (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10.5px]"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      只读保护
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live Host Summary & Quick Sensor Diagnostics */}
        <div className="surface-card p-5 lg:col-span-5 flex flex-col justify-between">
          <div>
            <h2 className="text-[14.5px] font-semibold">硬件保护与传感器明细</h2>
            <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
              覆盖显卡、CPU、内存 SPD 与磁盘健康状态
            </p>

            <div className="mt-4 space-y-2.5">
              {[
                {
                  icon: Thermometer,
                  label: 'GPU 风扇转速',
                  value: `${hardware.gpu.fanRpmPct.value}%`,
                  sub: `功耗上限 ${hardware.gpu.powerLimitW}W`,
                },
                {
                  icon: Zap,
                  label: '安全显存红线',
                  value: `${vramSafeLimit.toFixed(1)} GB`,
                  sub: `已预留 ${policy.vramSafetyMarginGb.toFixed(1)} GB 防 OOM 安全垫`,
                },
                {
                  icon: MemoryStick,
                  label: 'DDR5 内存温度监控',
                  value:
                    hardware.memory.maxTempC.status === 'ok'
                      ? `${hardware.memory.maxTempC.value?.toFixed(1)}°C`
                      : '硬件无传感器',
                  sub:
                    hardware.memory.maxTempC.status === 'ok'
                      ? `熔断线 ${policy.ramTempTripC}°C / 恢复 ${policy.ramTempRecoverC}°C`
                      : '当前模拟无 SPD 传感器的 DDR4 降级态',
                },
                {
                  icon: ShieldCheck,
                  label: '门禁拦截策略',
                  value: policy.conflictMode === 'strict-block' ? '严格禁止并发' : '安全串行队列',
                  sub: '任何超显存 / 超温操作事前直接拦截',
                },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="surface-panel flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--text-tertiary)' }} />
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium">{row.label}</div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                          {row.sub}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono-num shrink-0 text-[12.5px] font-semibold">
                      {row.value}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            className="mt-5 pt-4 flex items-center justify-between text-[12px]"
            style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <span>想测试爆显存拦截？点右上角「压测演练」</span>
            <button
              type="button"
              onClick={() => setPage('guard')}
              className="font-medium underline-offset-4 hover:underline cursor-pointer"
              style={{ color: 'var(--accent-blue)' }}
            >
              调整红线
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
