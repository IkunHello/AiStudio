import {
  Activity,
  Box,
  Flame,
  Gamepad2,
  Layers,
  Menu,
  Moon,
  OctagonX,
  Plus,
  RotateCcw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  Video,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { type NavPage, useStudio } from '../../store/useStudioStore';
import type { SimScenarioId } from '../../types/protocol';

const NAV_ITEMS: { id: NavPage; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: '概览', icon: Activity },
  { id: 'workbench', label: '工作台', icon: Sparkles },
  { id: 'tasks', label: '资产库', icon: Layers },
  { id: 'models', label: '模型库', icon: Box },
  { id: 'guard', label: '防爆门禁', icon: ShieldCheck },
  { id: 'settings', label: '主机接口', icon: Server },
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
    desc: '占用 ~9.5G 显存，测试再发任务被门禁拦截',
    icon: Terminal,
  },
  {
    id: 'launch-aaa-game',
    label: '模拟开启 3A 游戏',
    desc: '外部进程占 6.2G 显存，验证防撞车保护',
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [page]);

  const { hardware, tasks, policy } = state;
  const runningCount = tasks.filter((t) => t.status === 'running').length;

  const isBlocked = hardware.guardState.overall === 'blocked';
  const isCaution = hardware.guardState.overall === 'caution';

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
      className="flex h-screen w-full flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Top Airy Navigation Header (Ghost Pixels Pro inspired) */}
      <header
        className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 px-4 sm:px-7"
        style={{
          backgroundColor: 'var(--bg-header)',
          backdropFilter: 'blur(14px)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        {/* Left: Compact Menu Trigger + Glossy Obsidian Brand Squircle */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            title="展开导航与主机详情"
            className="btn-tactile flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setPage('dashboard')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="squircle-badge flex h-8 w-8 items-center justify-center rounded-[9px]">
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <path
                  d="M4 13.5L8.2 4.5H10.3L6.1 13.5H4ZM9.1 13.5L13.3 4.5H15.4L11.2 13.5H9.1Z"
                  fill="currentColor"
                />
              </svg>
            </div>
            <div className="leading-tight whitespace-nowrap">
              <div className="text-[13.5px] font-semibold tracking-tight">Kun AI Studio</div>
              <div className="text-[11px] font-medium font-mono-num" style={{ color: 'var(--text-tertiary)' }}>
                {Math.round(hardware.gpu.vramTotalGb)}G VRAM · {Math.round(hardware.memory.totalGb)}G RAM
              </div>
            </div>
          </button>
        </div>

        {/* Center: Clean Minimalist Tab Strip (Desktop) */}
        <nav className="hidden lg:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className="relative flex items-center gap-1.5 rounded-[10px] px-3.5 py-1.5 text-[13px] transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontWeight: active ? 600 : 500,
                }}
              >
                <span>{item.label}</span>
                {item.id === 'tasks' && runningCount > 0 && (
                  <span
                    className="font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {runningCount}
                  </span>
                )}
                {item.id === 'guard' && isBlocked && (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--status-danger-dot)' }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Quiet Hardware Telemetry Pill + Tactile Utility Icons + Obsidian CTA */}
        <div className="flex items-center gap-2">
          {/* Compact Live Pulse Pill (hidden on small screens) */}
          <button
            type="button"
            onClick={() => setPage('dashboard')}
            title="查看实时硬件监控"
            className="hidden xl:inline-flex items-center gap-2 rounded-[10px] px-3 py-1.5 text-[12px] font-mono-num transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: isBlocked
                  ? 'var(--status-danger-dot)'
                  : isCaution
                    ? 'var(--status-warn-dot)'
                    : 'var(--status-safe-dot)',
              }}
            />
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {hardware.gpu.vramUsedGb.toFixed(1)}/{hardware.gpu.vramTotalGb}G
            </span>
            <span style={{ color: 'var(--border-strong)' }}>|</span>
            <span>{hardware.gpu.tempC.value?.toFixed(0)}°C</span>
          </button>

          {/* Simulation Scenario Popover Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSimMenuOpen((v) => !v)}
              title="仿真压测演练（模拟游戏占用/高温熔断）"
              className="btn-tactile flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>

            {simMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setSimMenuOpen(false)} />
                <div
                  className="absolute right-0 mt-2 w-72 rounded-2xl p-2 z-40"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    boxShadow: 'var(--shadow-float)',
                  }}
                >
                  <div className="px-2.5 py-2">
                    <div className="text-[12px] font-semibold">压测演练场景</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      一键注入模拟负载，实测防爆门禁反应
                    </div>
                  </div>
                  <div className="space-y-0.5">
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
                            <div
                              className="text-[12px] font-medium"
                              style={{ color: 'var(--text-primary)' }}
                            >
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

          {/* Emergency Stop Square Icon Button */}
          <button
            type="button"
            onClick={handleEmergencyStop}
            title="紧急停止并清空显存"
            className="btn-tactile flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
            style={
              runningCount > 0
                ? {
                    backgroundColor: 'var(--status-danger-soft)',
                    color: 'var(--status-danger)',
                    borderColor: 'rgba(220,38,38,0.22)',
                  }
                : undefined
            }
          >
            <OctagonX className="h-3.5 w-3.5" />
          </button>

          {/* Theme Toggle Square Icon Button */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'light' ? '切换深色质感模式' : '切换浅色极简模式'}
            className="btn-tactile flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>

          {/* Primary Beveled Obsidian CTA (hidden on narrow phones since bottom bar goes directly to Workbench) */}
          <button
            type="button"
            onClick={() => setPage('workbench')}
            className="btn-primary hidden sm:inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-[12.5px] font-medium whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建任务</span>
          </button>
        </div>
      </header>

      {/* Slide-out Left Quick Drawer (for mobile or quick host inspection) */}
      {drawerOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderRight: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-float)',
            }}
          >
            <div className="flex items-center justify-between pb-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <div className="flex items-center gap-2.5">
                <div className="squircle-badge flex h-8 w-8 items-center justify-center rounded-[9px]">
                  <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                    <path
                      d="M4 13.5L8.2 4.5H10.3L6.1 13.5H4ZM9.1 13.5L13.3 4.5H15.4L11.2 13.5H9.1Z"
                      fill="currentColor"
                    />
                  </svg>
                </div>
                <div>
                  <div className="text-[13.5px] font-semibold">Kun AI Studio</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                    {hardware.hostName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="btn-tactile flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <nav className="mt-4 flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPage(item.id);
                      setDrawerOpen(false);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="surface-panel p-3.5 space-y-1.5 text-[11.5px]">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>当前连接</span>
                <span className="font-semibold">
                  {hardware.connectionMode === 'simulation' ? '仿真引擎' : '实机连接'}
                </span>
              </div>
              <div className="flex items-center justify-between font-mono-num">
                <span style={{ color: 'var(--text-secondary)' }}>安全显存红线</span>
                <span className="font-semibold">
                  {(hardware.gpu.vramTotalGb - policy.vramSafetyMarginGb).toFixed(1)} / {Math.round(hardware.gpu.vramTotalGb)} GB
                </span>
              </div>
              <div className="flex items-center justify-between font-mono-num">
                <span style={{ color: 'var(--text-secondary)' }}>物理内存</span>
                <span className="font-semibold">
                  {hardware.memory.usedGb.toFixed(1)} / {Math.round(hardware.memory.totalGb)} GB
                </span>
              </div>
            </div>
          </aside>
        </>
      )}

      {/* Main Scrollable Viewport */}
      <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto pb-20 lg:pb-0">
        {children}
      </main>

      {/* Mobile PWA Bottom Tab Bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around px-2 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] lg:hidden"
        style={{
          backgroundColor: 'var(--bg-header)',
          backdropFilter: 'blur(16px)',
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setPage(item.id)}
              className="flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10.5px] transition-colors cursor-pointer"
              style={{
                color: active ? 'var(--text-primary)' : 'var(--text-tertiary)',
                fontWeight: active ? 600 : 500,
              }}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Subtle Tactile Floating Toasts (lifted above mobile bottom bar on < lg) */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 inset-x-4 z-50 flex flex-col gap-2 lg:inset-x-auto lg:bottom-5 lg:right-5 lg:max-w-sm">
          {toasts.map((t) => {
            const dot =
              t.tone === 'danger'
                ? 'var(--status-danger-dot)'
                : t.tone === 'warn'
                  ? 'var(--status-warn-dot)'
                  : t.tone === 'success'
                    ? 'var(--status-safe-dot)'
                    : 'var(--text-primary)';
            return (
              <div
                key={t.id}
                className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[12.5px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: dot }}
                />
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
