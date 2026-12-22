import {
  Activity,
  Box,
  Cpu,
  Flame,
  Gamepad2,
  Layers,
  Menu,
  Moon,
  OctagonX,
  RotateCcw,
  Server,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Video,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { type NavPage, useStudio } from '../../store/useStudioStore';
import type { SimScenarioId } from '../../types/protocol';

const NAV_ITEMS: { id: NavPage; label: string; icon: React.ElementType; desc: string }[] = [
  { id: 'dashboard', label: '硬件监控', icon: Activity, desc: '实时传感器与显存雷达' },
  { id: 'workbench', label: 'AI 工作台', icon: Sparkles, desc: '对话 · 生图 · 生视频' },
  { id: 'models', label: '模型中心', icon: Box, desc: '12G+64G 推荐模型与槽位' },
  { id: 'tasks', label: '任务与作品', icon: Layers, desc: '队列 · 拦截审计 · 画廊' },
  { id: 'guard', label: '防爆门禁', icon: ShieldCheck, desc: '显存与温控安全策略' },
  { id: 'settings', label: '主机与接口', icon: Server, desc: '云端连接 · API 契约' },
];

const SIM_SCENARIOS: {
  id: SimScenarioId;
  label: string;
  desc: string;
  icon: React.ElementType;
}[] = [
  {
    id: 'run-heavy-llm',
    label: '运行 Qwen3-14B 对话',
    desc: '占用 ~9.5G 显存，测试再发任务被拦截',
    icon: Terminal,
  },
  {
    id: 'launch-aaa-game',
    label: '模拟开启 3A 游戏',
    desc: '外部进程占 6.2G 显存，验证防撞车',
    icon: Gamepad2,
  },
  {
    id: 'gpu-overheat',
    label: '模拟显卡高温 86°C',
    desc: '触发高温熔断与滞回冷却保护',
    icon: Flame,
  },
  {
    id: 'run-video-offload',
    label: '运行 Wan 2.2 14B 视频',
    desc: '体验 64G 内存 Offload 满载曲线',
    icon: Video,
  },
  {
    id: 'idle-healthy',
    label: '恢复健康空闲态',
    desc: '清空模拟负载与温度异常',
    icon: RotateCcw,
  },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state, page, setPage, theme, toggleTheme, client, pushToast, toasts, dismissToast } =
    useStudio();
  const [simMenuOpen, setSimMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const { hardware, tasks, policy } = state;
  const runningCount = tasks.filter((t) => t.status === 'running').length;
  const blockedCount = tasks.filter((t) => t.status === 'blocked').length;

  const guardTone =
    hardware.guardState.overall === 'blocked'
      ? { color: 'var(--status-danger)', bg: 'var(--status-danger-soft)', label: '风险拦截中' }
      : hardware.guardState.overall === 'caution'
        ? { color: 'var(--status-warn)', bg: 'var(--status-warn-soft)', label: '高负载关注' }
        : { color: 'var(--status-safe)', bg: 'var(--status-safe-soft)', label: '护航正常' };

  const handleEmergencyStop = () => {
    client.emergencyStop();
    pushToast({
      tone: 'danger',
      title: '已执行紧急停止（Emergency Stop）',
      detail: '所有运行中任务已中止，显存驻留模型已强制清空。',
    });
  };

  const handleScenario = (s: (typeof SIM_SCENARIOS)[number]) => {
    client.triggerScenario(s.id);
    setSimMenuOpen(false);
    pushToast({
      tone: s.id === 'gpu-overheat' || s.id === 'launch-aaa-game' ? 'warn' : 'info',
      title: `仿真场景：${s.label}`,
      detail: s.desc,
    });
  };

  return (
    <div
      className="flex h-screen w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Minimalist Navigation Rail */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[236px] shrink-0 flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{
          backgroundColor: 'var(--bg-rail)',
          borderRight: '1px solid var(--border-subtle)',
        }}
      >
        {/* Brand Header */}
        <div className="flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[13px] font-bold tracking-tight"
              style={{
                backgroundColor: 'var(--action-bg)',
                color: 'var(--action-text)',
              }}
            >
              K
            </div>
            <div className="leading-tight">
              <div className="text-[13.5px] font-semibold tracking-tight">Kun AI Studio</div>
              <div className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                Personal AI Cloud
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-ghost rounded-lg p-1.5 lg:hidden"
            onClick={() => setMobileNavOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 px-2.5 py-3 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPage(item.id);
                  setMobileNavOpen(false);
                }}
                className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all duration-150 cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon
                  className="h-[17px] w-[17px] shrink-0 transition-colors"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-tertiary)',
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className={`text-[13px] ${active ? 'font-semibold' : 'font-medium'}`}>
                      {item.label}
                    </span>
                    {item.id === 'tasks' && runningCount > 0 && (
                      <span
                        className="font-mono-num rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: 'var(--accent-blue-soft)',
                          color: 'var(--accent-blue)',
                        }}
                      >
                        {runningCount}
                      </span>
                    )}
                    {item.id === 'guard' && hardware.guardState.overall === 'blocked' && (
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: 'var(--status-danger)' }}
                      />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Bottom Connected Host Card */}
        <div className="p-3" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <div
            className="rounded-xl p-3 cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
            }}
            onClick={() => setPage('settings')}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: 'var(--status-safe)' }}
                />
                <span className="truncate text-[12px] font-medium">{hardware.hostName}</span>
              </div>
              <span
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: 'var(--accent-blue-soft)',
                  color: 'var(--accent-blue)',
                }}
              >
                {hardware.connectionMode === 'simulation' ? '仿真' : '实机'}
              </span>
            </div>
            <div
              className="mt-1.5 flex items-center justify-between text-[11px] font-mono-num"
              style={{ color: 'var(--text-tertiary)' }}
            >
              <span>RTX 4070 Ti · 12G</span>
              <span>64G {hardware.memory.type}</span>
            </div>
            {blockedCount > 0 && (
              <div
                className="mt-2 pt-2 text-[10.5px] flex items-center justify-between"
                style={{
                  borderTop: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span>已累计防爆拦截</span>
                <span className="font-mono-num font-semibold" style={{ color: 'var(--status-safe)' }}>
                  {blockedCount} 次
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Persistent Hardware Pulse Header */}
        <header
          className="flex h-14 shrink-0 items-center justify-between gap-3 px-4 lg:px-6"
          style={{
            backgroundColor: 'var(--bg-overlay)',
            borderBottom: '1px solid var(--border-subtle)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              className="btn-ghost rounded-lg p-1.5 lg:hidden"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Always-On Quiet Hardware Pulse Strip */}
            <div
              className="hidden sm:flex items-center gap-3 rounded-full px-3.5 py-1.5 text-[12px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
                <span style={{ color: 'var(--text-secondary)' }}>显存</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{
                    color:
                      hardware.gpu.vramUsedGb >= 12 - policy.vramSafetyMarginGb
                        ? 'var(--status-danger)'
                        : 'var(--text-primary)',
                  }}
                >
                  {hardware.gpu.vramUsedGb.toFixed(1)}/{hardware.gpu.vramTotalGb}G
                </span>
              </span>

              <span className="h-3 w-[1px]" style={{ backgroundColor: 'var(--border-strong)' }} />

              <span className="inline-flex items-center gap-1.5 font-mono-num">
                <span style={{ color: 'var(--text-secondary)' }}>GPU</span>
                <span
                  className="font-semibold"
                  style={{
                    color:
                      (hardware.gpu.tempC.value ?? 0) >= policy.gpuTempTripC
                        ? 'var(--status-danger)'
                        : (hardware.gpu.tempC.value ?? 0) >= policy.gpuTempTripC - 6
                          ? 'var(--status-warn)'
                          : 'var(--text-primary)',
                  }}
                >
                  {hardware.gpu.tempC.value?.toFixed(0)}°C
                </span>
              </span>

              <span className="hidden md:inline-block h-3 w-[1px]" style={{ backgroundColor: 'var(--border-strong)' }} />

              <span className="hidden md:inline-flex items-center gap-1.5 font-mono-num">
                <span style={{ color: 'var(--text-secondary)' }}>RAM</span>
                <span>
                  {hardware.memory.usedGb.toFixed(0)}/{hardware.memory.totalGb}G
                </span>
              </span>

              <span className="hidden xl:inline-block h-3 w-[1px]" style={{ backgroundColor: 'var(--border-strong)' }} />

              <span
                className="hidden xl:inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: guardTone.bg, color: guardTone.color }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: guardTone.color }} />
                {guardTone.label}
              </span>
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2">
            {/* Simulation Stress Test Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setSimMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-all cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent-blue)' }} />
                <span>压测演练</span>
              </button>

              {simMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setSimMenuOpen(false)} />
                  <div
                    className="absolute right-0 mt-2 w-72 rounded-2xl p-2 z-40"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      boxShadow: 'var(--shadow-float)',
                    }}
                  >
                    <div className="px-2.5 py-1.5">
                      <div className="text-[11.5px] font-semibold">一键仿真硬件状态</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                        用于验证爆显存、游戏占用与高温拦截体验
                      </div>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {SIM_SCENARIOS.map((s) => {
                        const Icon = s.icon;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleScenario(s)}
                            className="btn-ghost flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left cursor-pointer"
                          >
                            <Icon
                              className="mt-0.5 h-3.5 w-3.5 shrink-0"
                              style={{ color: 'var(--text-secondary)' }}
                            />
                            <div>
                              <div className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                                {s.label}
                              </div>
                              <div className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                                {s.desc}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Emergency Stop Button */}
            <button
              type="button"
              onClick={handleEmergencyStop}
              title="紧急停止所有任务并清空显存"
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-all cursor-pointer"
              style={{
                backgroundColor:
                  runningCount > 0 ? 'var(--status-danger-soft)' : 'var(--bg-surface)',
                border: `1px solid ${runningCount > 0 ? 'rgba(248,113,113,0.35)' : 'var(--border-subtle)'}`,
                color: runningCount > 0 ? 'var(--status-danger)' : 'var(--text-secondary)',
              }}
            >
              <OctagonX className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">急停清显存</span>
            </button>

            {/* Theme Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
              className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full cursor-pointer"
              style={{ border: '1px solid var(--border-subtle)' }}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>

      {/* Subtle Floating Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => {
            const accent =
              t.tone === 'danger'
                ? 'var(--status-danger)'
                : t.tone === 'warn'
                  ? 'var(--status-warn)'
                  : t.tone === 'success'
                    ? 'var(--status-safe)'
                    : 'var(--accent-blue)';
            return (
              <div
                key={t.id}
                className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[12.5px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-strong)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t.title}
                  </div>
                  {t.detail && (
                    <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                      {t.detail}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="btn-ghost rounded-md p-0.5 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
