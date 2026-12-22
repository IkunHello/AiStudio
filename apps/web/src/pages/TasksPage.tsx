import {
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Layers,
  Plus,
  Search,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStudio } from '../store/useStudioStore';
import type { TaskStatus } from '../types/protocol';

const STATUS_META: Record<
  TaskStatus,
  { label: string; color: string; bg: string; icon: React.ElementType }
> = {
  running: {
    label: '运行中',
    color: 'var(--text-primary)',
    bg: 'var(--bg-surface-2)',
    icon: Layers,
  },
  queued: {
    label: '安全队列',
    color: 'var(--status-warn)',
    bg: 'var(--status-warn-soft)',
    icon: Clock,
  },
  completed: {
    label: '已完成',
    color: 'var(--status-safe)',
    bg: 'var(--status-safe-soft)',
    icon: CheckCircle2,
  },
  blocked: {
    label: '风险拦截',
    color: 'var(--status-danger)',
    bg: 'var(--status-danger-soft)',
    icon: ShieldAlert,
  },
  cancelled: {
    label: '已中止',
    color: 'var(--text-tertiary)',
    bg: 'var(--bg-surface-2)',
    icon: XCircle,
  },
  failed: {
    label: '失败',
    color: 'var(--status-danger)',
    bg: 'var(--status-danger-soft)',
    icon: XCircle,
  },
};

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const TasksPage: React.FC = () => {
  const { state, client, setPage, setSelectedWorkbenchModelId } = useStudio();
  const [tab, setTab] = useState<'all' | 'completed' | 'blocked' | 'gallery'>('all');
  const [query, setQuery] = useState('');

  const tasks = state.tasks;
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const blockedTasks = tasks.filter((t) => t.status === 'blocked');
  const artifacts = tasks.filter((t) => Boolean(t.artifact));

  const visibleTasks = useMemo(() => {
    const base =
      tab === 'blocked' ? blockedTasks : tab === 'completed' ? completedTasks : tasks;
    if (!query.trim()) return base;
    const q = query.toLowerCase();
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.modelName.toLowerCase().includes(q) ||
        t.prompt.toLowerCase().includes(q)
    );
  }, [tab, tasks, blockedTasks, completedTasks, query]);

  return (
    <div className="mx-auto max-w-[1220px] px-5 py-9 sm:px-8 sm:py-12 space-y-6">
      {/* Header (Reference Screenshots 2 & 3 "Messages" style) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.03em]">任务记录与作品库</h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            追踪主机每次推理、实测显存峰值与 Resource Guard 风险拦截审计
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPage('workbench')}
          className="btn-primary inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          新建 AI 任务
        </button>
      </div>

      {/* Segmented Count Pill Tray + Search */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="pill-tray inline-flex flex-wrap items-center gap-1 self-start">
          {(
            [
              { id: 'all', label: '全部', count: tasks.length },
              { id: 'completed', label: '已完成', count: completedTasks.length },
              { id: 'blocked', label: '风险拦截', count: blockedTasks.length },
              { id: 'gallery', label: '成品画廊', count: artifacts.length },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                {item.id === 'completed' && (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--status-safe-dot)' }}
                  />
                )}
                {item.id === 'blocked' && (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--status-danger-dot)' }}
                  />
                )}
                <span>{item.label}</span>
                <span
                  className="font-mono-num rounded-md px-1.5 text-[10.5px]"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                    color: 'var(--text-tertiary)',
                  }}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        {tab !== 'gallery' && (
          <div
            className="flex md:w-64 items-center gap-2 rounded-[10px] px-3 py-2"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <Search className="h-3.5 w-3.5" style={{ color: 'var(--text-tertiary)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tasks or prompts..."
              className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-[var(--text-tertiary)]"
            />
          </div>
        )}
      </div>

      {tab === 'gallery' ? (
        artifacts.length === 0 ? (
          <div className="surface-card flex flex-col items-center justify-center py-16 text-center">
            <ImageIcon className="h-7 w-7" style={{ color: 'var(--text-tertiary)' }} />
            <p className="mt-3 text-[14px] font-medium">暂无生图或生视频成品</p>
            <button
              type="button"
              onClick={() => setPage('workbench')}
              className="btn-primary mt-4 rounded-[10px] px-4 py-2 text-[12.5px] font-medium cursor-pointer"
            >
              前往 AI 工作台生成
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {artifacts.map((t) => (
              <div key={t.id} className="surface-card overflow-hidden flex flex-col">
                {t.artifact?.previewDataUrl && (
                  <img
                    src={t.artifact.previewDataUrl}
                    alt={t.artifact.title}
                    className="h-48 w-full object-cover"
                  />
                )}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14.5px] font-semibold">{t.artifact?.title}</span>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[10.5px] font-medium"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {t.modelName}
                      </span>
                    </div>
                    <p
                      className="mt-1.5 line-clamp-2 text-[12px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {t.prompt}
                    </p>
                  </div>

                  <div
                    className="mt-4 pt-3 flex items-center justify-between text-[11.5px] font-mono-num"
                    style={{
                      borderTop: '1px solid var(--border-subtle)',
                      color: 'var(--text-tertiary)',
                    }}
                  >
                    <span>
                      显存 {t.peakVramGb ?? t.estimatedVramGb}G · 内存 {t.peakRamGb ?? t.estimatedRamGb}G
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedWorkbenchModelId(t.modelId);
                        setPage('workbench');
                      }}
                      className="font-sans font-semibold hover:underline cursor-pointer"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      复用模型 →
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* Hairline Clean Data Table (Exact Reference Screenshots 2 & 3 Table Feel) */
        <div className="surface-card overflow-hidden">
          <div className="overflow-x-auto">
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
                  <th className="py-3 pl-5 pr-3 font-medium">任务标题</th>
                  <th className="py-3 px-3 font-medium">模型</th>
                  <th className="py-3 px-3 font-medium">时间</th>
                  <th className="py-3 px-3 font-medium">显存 / 内存</th>
                  <th className="py-3 px-3 font-medium">状态</th>
                  <th className="py-3 pl-3 pr-5 font-medium">提示词 / 拦截依据</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {visibleTasks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-14 text-center text-[13px]"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      暂无符合条件的记录
                    </td>
                  </tr>
                ) : (
                  visibleTasks.map((t) => {
                    const meta = STATUS_META[t.status];
                    const Icon = meta.icon;
                    return (
                      <tr
                        key={t.id}
                        className="transition-colors hover:bg-[var(--bg-table-hover)]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <td className="py-3.5 pl-5 pr-3 font-medium whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span>{t.title}</span>
                            {(t.status === 'running' || t.status === 'queued') && (
                              <button
                                type="button"
                                onClick={() => client.cancelTask(t.id)}
                                title="中止任务"
                                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--status-danger-soft)',
                                  color: 'var(--status-danger)',
                                }}
                              >
                                <Square className="h-2.5 w-2.5" /> 中止
                              </button>
                            )}
                          </div>
                          {t.status === 'running' && (
                            <div
                              className="mt-1.5 h-1 w-32 overflow-hidden rounded-full"
                              style={{ backgroundColor: 'var(--bg-surface-2)' }}
                            >
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${t.progressPct}%`,
                                  backgroundColor: 'var(--text-primary)',
                                }}
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 font-mono-num whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                          {t.modelName}
                        </td>
                        <td className="py-3.5 px-3 font-mono-num whitespace-nowrap" style={{ color: 'var(--text-tertiary)' }}>
                          {fmtTime(t.createdAt)}
                        </td>
                        <td className="py-3.5 px-3 font-mono-num whitespace-nowrap">
                          <span className="font-semibold">{t.peakVramGb ?? t.estimatedVramGb}G</span>
                          <span style={{ color: 'var(--text-tertiary)' }}>
                            {' '}
                            / {t.peakRamGb ?? t.estimatedRamGb}G
                          </span>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                            style={{ backgroundColor: meta.bg, color: meta.color }}
                          >
                            <Icon className="h-3 w-3" />
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3.5 pl-3 pr-5 max-w-[340px]">
                          {t.blockReason ? (
                            <div className="truncate text-[12px]" style={{ color: 'var(--status-danger)' }} title={t.blockReason}>
                              {t.blockReason}
                            </div>
                          ) : (
                            <div className="truncate text-[12px]" style={{ color: 'var(--text-secondary)' }} title={t.prompt}>
                              {t.prompt}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
