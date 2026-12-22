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

  const vramSafeLimit = Number((hardware.gpu.vramTotalGb - policy.vramSafetyMarginGb).toFixed(1));
  const ramSafeLimit = Number((hardware.memory.totalGb - policy.ramSafetyMarginGb).toFixed(1));

  const runStress = (id: SimScenarioId, label: string) => {
    client.triggerScenario(id);
    pushToast({
      tone: id === 'idle-healthy' ? 'success' : 'warn',
      title: `已触发演练：${label}`,
      detail: '可前往「硬件监控」或「AI 工作台」查看门禁拦截反应。',
    });
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            Resource Guard · 事前硬门禁与硬件保护红线
          </div>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight">性能风险防爆门禁策略</h1>
        </div>
        <button
          type="button"
          onClick={() => setPage('workbench')}
          className="btn-primary rounded-full px-4 py-2 text-[12.5px] font-medium cursor-pointer self-start sm:self-auto"
        >
          去工作台实测拦截效果
        </button>
      </div>

      {/* Mode & Core Switches */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Conflict Strategy Card */}
        <div className="surface-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" style={{ color: 'var(--accent-blue)' }} />
            <h2 className="text-[15px] font-semibold">并发冲突处理模式</h2>
          </div>
          <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
            当主机已有重型任务占用 4070 Ti 显存时，新任务到达后的默认保护动作：
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => client.updatePolicy({ conflictMode: 'strict-block' })}
              className="rounded-xl p-3.5 text-left transition-all cursor-pointer"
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
              <div className="text-[13px] font-semibold">严格禁止执行（推荐）</div>
              <div className="mt-1 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                有显存溢出或冲突风险直接拒绝（按钮置灰 / API 409），绝不冒进。
              </div>
            </button>

            <button
              type="button"
              onClick={() => client.updatePolicy({ conflictMode: 'safe-queue' })}
              className="rounded-xl p-3.5 text-left transition-all cursor-pointer"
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
              <div className="text-[13px] font-semibold">安全串行排队</div>
              <div className="mt-1 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                任务进入串行队列，等上一任务彻底释放显存并降温后再启动。
              </div>
            </button>
          </div>

          <div
            className="pt-3 space-y-3"
            style={{ borderTop: '1px solid var(--border-subtle)' }}
          >
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[13px] font-medium">游戏 / 剪辑防打扰模式</div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  开启后屏蔽所有远程或后台重型 GPU 任务，保障前台流畅
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.gameMode}
                onChange={(e) => client.updatePolicy({ gameMode: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-blue)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-[13px] font-medium">预览无 SPD 传感器降级态（模拟 DDR4）</div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  验证主板/内存不支持温度读取时，界面优雅降级且不误报熔断
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.simulateDdr4NoSensor}
                onChange={(e) =>
                  client.updatePolicy({ simulateDdr4NoSensor: e.target.checked })
                }
                className="h-4 w-4 accent-[var(--accent-blue)]"
              />
            </label>
          </div>
        </div>

        {/* Memory & Thermal Threshold Sliders */}
        <div className="surface-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" style={{ color: 'var(--status-warn)' }} />
            <h2 className="text-[15px] font-semibold">显存、内存与温度安全红线</h2>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-[12.5px]">
                <span>显存防 OOM 安全垫（12GB 上限）</span>
                <span className="font-mono-num font-semibold">
                  预留 {policy.vramSafetyMarginGb.toFixed(1)} GB → 红线 {vramSafeLimit} GB
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.1}
                value={policy.vramSafetyMarginGb}
                onChange={(e) =>
                  client.updatePolicy({ vramSafetyMarginGb: Number(e.target.value) })
                }
                className="mt-1.5 w-full accent-[var(--accent-blue)]"
              />
            </div>

            <div>
              <div className="flex justify-between text-[12.5px]">
                <span>64G 内存预留余量（防卸载卡死）</span>
                <span className="font-mono-num font-semibold">
                  预留 {policy.ramSafetyMarginGb.toFixed(0)} GB → 红线 {ramSafeLimit} GB
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={16}
                step={1}
                value={policy.ramSafetyMarginGb}
                onChange={(e) =>
                  client.updatePolicy({ ramSafetyMarginGb: Number(e.target.value) })
                }
                className="mt-1.5 w-full accent-[var(--accent-blue)]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
              <div className="surface-panel p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  GPU 高温熔断 / 恢复
                </div>
                <div className="mt-1 font-mono-num text-[14px] font-semibold">
                  {policy.gpuTempTripC}°C / {policy.gpuTempRecoverC}°C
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
                  className="mt-2 w-full accent-[var(--status-danger)]"
                />
              </div>

              <div className="surface-panel p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  CPU 高温熔断 / 恢复
                </div>
                <div className="mt-1 font-mono-num text-[14px] font-semibold">
                  {policy.cpuTempTripC}°C / {policy.cpuTempRecoverC}°C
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
                  className="mt-2 w-full accent-[var(--status-danger)]"
                />
              </div>

              <div className="surface-panel p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  DDR5 内存熔断 / 恢复
                </div>
                <div className="mt-1 font-mono-num text-[14px] font-semibold">
                  {policy.ramTempTripC}°C / {policy.ramTempRecoverC}°C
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
                  className="mt-2 w-full accent-[var(--status-danger)]"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Stress-Test Simulation Lab */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold">防爆门禁互动压测实验室（Phase 1 仿真）</h2>
            <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
              无需真实烤机，点击下方任意场景立即向监控与门禁注入高风险负载，验证拦截效果
            </p>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-mono-num"
            style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
          >
            <MemoryStick className="h-3 w-3" />
            当前已用显存 {hardware.gpu.vramUsedGb.toFixed(1)}G · GPU {hardware.gpu.tempC.value?.toFixed(0)}°C
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              id: 'run-heavy-llm' as SimScenarioId,
              title: '运行 14B 大模型',
              desc: '占 ~9.5G 显存，再点生图会被拦下',
              icon: Terminal,
            },
            {
              id: 'launch-aaa-game' as SimScenarioId,
              title: '模拟开 3A 游戏',
              desc: '外部进程占 6.2G，触发外部防撞车',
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
              desc: '观察 64G 内存飙升至 ~43G Offload',
              icon: Video,
            },
            {
              id: 'idle-healthy' as SimScenarioId,
              title: '恢复空闲健康',
              desc: '重置所有模拟负载与温度异常',
              icon: RotateCcw,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => runStress(card.id, card.title)}
                className="surface-panel p-4 text-left transition-all hover:border-[var(--border-strong)] cursor-pointer"
              >
                <Icon className="h-4 w-4" style={{ color: 'var(--accent-blue)' }} />
                <div className="mt-2.5 text-[13px] font-semibold">{card.title}</div>
                <div className="mt-1 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
                  {card.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
