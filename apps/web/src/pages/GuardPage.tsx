import {
  Flame,
  Gamepad2,
  MemoryStick,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Video,
} from 'lucide-react';
import React from 'react';
import { useStudio } from '../store/useStudioStore';
import type { SimScenarioId } from '../types/protocol';

export const GuardPage: React.FC = () => {
  const { state, client, pushToast, setPage } = useStudio();
  const { policy, hardware } = state;

  const vramSafeLimit = Number(
    Math.max(1, hardware.gpu.vramTotalGb - policy.vramSafetyMarginGb).toFixed(1)
  );
  const ramTotalRound = Math.round(hardware.memory.totalGb);
  const ramSliderMax = Math.min(16, Math.max(4, Math.floor(hardware.memory.totalGb - 8)));
  const effectiveRamMargin = Math.min(policy.ramSafetyMarginGb, ramSliderMax);
  const ramSafeLimit = Number(
    Math.max(8, hardware.memory.totalGb - effectiveRamMargin).toFixed(1)
  );

  const runStress = (id: SimScenarioId, label: string) => {
    client.triggerScenario(id);
    pushToast({
      tone: id === 'idle-healthy' ? 'success' : 'warn',
      title: `已触发演练：${label}`,
      detail: '可前往「概览」或「工作台」查看实时拦截效果。',
    });
  };

  return (
    <div className="mx-auto max-w-[1220px] px-5 py-9 sm:px-8 sm:py-12 space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.03em]">防爆门禁策略</h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            配置 {hardware.gpu.vramTotalGb}G 显存安全垫、{ramTotalRound}G 内存边界、温度滞回熔断线与并发拦截策略
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPage('workbench')}
          className="btn-primary rounded-[10px] px-4 py-2 text-[12.5px] font-medium cursor-pointer self-start sm:self-auto"
        >
          去工作台实测拦截
        </button>
      </div>

      {/* Main Strategy Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Conflict & Protection Toggles */}
        <div className="surface-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="icon-orb flex h-9 w-9 items-center justify-center">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15.5px] font-semibold">并发冲突保护模式</h2>
              <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                已有独占任务占用 4070 Ti 显存时的默认处理方式
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => client.updatePolicy({ conflictMode: 'strict-block' })}
              className="rounded-2xl p-4 text-left transition-all cursor-pointer"
              style={{
                backgroundColor:
                  policy.conflictMode === 'strict-block' ? 'var(--bg-surface-2)' : 'transparent',
                border: `1.5px solid ${
                  policy.conflictMode === 'strict-block'
                    ? 'var(--text-primary)'
                    : 'var(--border-subtle)'
                }`,
              }}
            >
              <div className="text-[13.5px] font-semibold">严格禁止并发（推荐）</div>
              <div className="mt-1 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                有显存溢出风险直接锁定执行（API 409），绝不冒进爆显存。
              </div>
            </button>

            <button
              type="button"
              onClick={() => client.updatePolicy({ conflictMode: 'safe-queue' })}
              className="rounded-2xl p-4 text-left transition-all cursor-pointer"
              style={{
                backgroundColor:
                  policy.conflictMode === 'safe-queue' ? 'var(--bg-surface-2)' : 'transparent',
                border: `1.5px solid ${
                  policy.conflictMode === 'safe-queue'
                    ? 'var(--text-primary)'
                    : 'var(--border-subtle)'
                }`,
              }}
            >
              <div className="text-[13.5px] font-semibold">安全串行排队</div>
              <div className="mt-1 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                任务进入串行队列，待上一个彻底释放显存并降温后再启动。
              </div>
            </button>
          </div>

          <div
            className="pt-4 space-y-3.5"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[13px] font-semibold">游戏 / 剪辑防打扰模式</div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  开启后全面屏蔽后台重型 GPU 任务，保障前台流畅体验
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.gameMode}
                onChange={(e) => client.updatePolicy({ gameMode: e.target.checked })}
                className="h-4 w-4 accent-[var(--text-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[13px] font-semibold">跨引擎自动强卸空闲 Ollama 显存</div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  ComfyUI / Hunyuan3D / Brush 3DGS 启动前自动下发 keep_alive=0 避免 12G 显存撞车
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.autoEvictIdleOllama}
                onChange={(e) => client.updatePolicy({ autoEvictIdleOllama: e.target.checked })}
                className="h-4 w-4 accent-[var(--text-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[13px] font-semibold">本地受阻时自动推荐云端兜底</div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  显存溢出、高温或游戏中时，在门禁卡提供一键切 DeepSeek / RunningHub 选项
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.allowCloudFallback}
                onChange={(e) => client.updatePolicy({ allowCloudFallback: e.target.checked })}
                className="h-4 w-4 accent-[var(--text-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[13px] font-semibold">预览无 SPD 传感器降级态（模拟 DDR4）</div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  主板不支持读取内存温度时，透明标注「无传感器」而不误报
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.simulateDdr4NoSensor}
                onChange={(e) => client.updatePolicy({ simulateDdr4NoSensor: e.target.checked })}
                className="h-4 w-4 accent-[var(--text-primary)]"
              />
            </label>
          </div>
        </div>

        {/* Right: Resource & Thermal Sliders */}
        <div className="surface-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="icon-orb flex h-9 w-9 items-center justify-center">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15.5px] font-semibold">显存、内存与高温滞回红线</h2>
              <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                所有红线实时生效，保护硬件不崩溃、不过热
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between gap-2 text-[12.5px]">
                <span className="font-medium">
                  显存防 OOM 安全垫（{hardware.gpu.vramTotalGb}GB）
                </span>
                <span className="font-mono-num shrink-0 font-semibold">
                  预留 {policy.vramSafetyMarginGb.toFixed(1)}G → 上限 {vramSafeLimit}G
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.1}
                value={policy.vramSafetyMarginGb}
                onChange={(e) => client.updatePolicy({ vramSafetyMarginGb: Number(e.target.value) })}
                className="mt-1.5 w-full accent-[var(--text-primary)]"
              />
            </div>

            <div>
              <div className="flex justify-between gap-2 text-[12.5px]">
                <span className="font-medium">{ramTotalRound}G 内存预留余量</span>
                <span className="font-mono-num shrink-0 font-semibold">
                  预留 {effectiveRamMargin.toFixed(0)}G → 上限 {ramSafeLimit}G
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={ramSliderMax}
                step={1}
                value={effectiveRamMargin}
                onChange={(e) => client.updatePolicy({ ramSafetyMarginGb: Number(e.target.value) })}
                className="mt-1.5 w-full accent-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
              <div className="surface-panel p-3.5">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  GPU 熔断 / 恢复
                </div>
                <div className="mt-1 font-mono-num text-[14.5px] font-semibold">
                  {policy.gpuTempTripC}° / {policy.gpuTempRecoverC}°
                </div>
                <input
                  type="range"
                  min={72}
                  max={88}
                  value={policy.gpuTempTripC}
                  onChange={(e) => {
                    const trip = Number(e.target.value);
                    client.updatePolicy({
                      gpuTempTripC: trip,
                      gpuTempRecoverC: Math.min(policy.gpuTempRecoverC, trip - 6),
                    });
                  }}
                  className="mt-2 w-full accent-[var(--text-primary)]"
                />
              </div>

              <div className="surface-panel p-3.5">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  CPU 熔断 / 恢复
                </div>
                <div className="mt-1 font-mono-num text-[14.5px] font-semibold">
                  {policy.cpuTempTripC}° / {policy.cpuTempRecoverC}°
                </div>
                <input
                  type="range"
                  min={78}
                  max={95}
                  value={policy.cpuTempTripC}
                  onChange={(e) => {
                    const trip = Number(e.target.value);
                    client.updatePolicy({
                      cpuTempTripC: trip,
                      cpuTempRecoverC: Math.min(policy.cpuTempRecoverC, trip - 8),
                    });
                  }}
                  className="mt-2 w-full accent-[var(--text-primary)]"
                />
              </div>

              <div className="surface-panel p-3.5">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  DDR5 熔断 / 恢复
                </div>
                <div className="mt-1 font-mono-num text-[14.5px] font-semibold">
                  {policy.ramTempTripC}° / {policy.ramTempRecoverC}°
                </div>
                <input
                  type="range"
                  min={50}
                  max={70}
                  value={policy.ramTempTripC}
                  onChange={(e) => {
                    const trip = Number(e.target.value);
                    client.updatePolicy({
                      ramTempTripC: trip,
                      ramTempRecoverC: Math.min(policy.ramTempRecoverC, trip - 6),
                    });
                  }}
                  className="mt-2 w-full accent-[var(--text-primary)]"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tactile Stress-Test Lab Grid */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight">压测演练实验室</h2>
            <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              点击任意场景立即注入仿真硬件风险，实测防爆门禁反应
            </p>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-mono-num"
            style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
          >
            <MemoryStick className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
            当前显存 {hardware.gpu.vramUsedGb.toFixed(1)}G · GPU{' '}
            {hardware.gpu.tempC.value !== null ? `${hardware.gpu.tempC.value.toFixed(0)}°C` : '--'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              id: 'run-heavy-llm' as SimScenarioId,
              title: '运行 14B 大模型',
              desc: '占 ~9.5G 显存，再发重任务将被拦下',
              icon: Terminal,
            },
            {
              id: 'launch-aaa-game' as SimScenarioId,
              title: '模拟开 3A 游戏',
              desc: '外部占 6.2G 显存，验证防撞车扣减',
              icon: Gamepad2,
            },
            {
              id: 'gpu-overheat' as SimScenarioId,
              title: '模拟 GPU 86°C',
              desc: '触发高温熔断并演示滞回降温恢复',
              icon: Flame,
            },
            {
              id: 'run-video-offload' as SimScenarioId,
              title: '跑 Wan 2.2 14B',
              desc: '体验 64G 内存飙升至 ~43G Offload',
              icon: Video,
            },
            {
              id: 'idle-healthy' as SimScenarioId,
              title: '恢复空闲健康',
              desc: '清空所有模拟负载与温度异常',
              icon: RotateCcw,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => runStress(card.id, card.title)}
                className="surface-card p-5 text-left transition-all hover:border-[var(--border-strong)] cursor-pointer flex flex-col justify-between"
              >
                <div className="icon-orb flex h-9 w-9 items-center justify-center">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="mt-5">
                  <div className="text-[13.5px] font-semibold">{card.title}</div>
                  <div
                    className="mt-1 text-[11.5px] leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {card.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
