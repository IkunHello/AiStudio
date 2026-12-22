import {
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Layers,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import React, { useState } from 'react';
import { useStudio } from '../store/useStudioStore';
import type { TaskStatus } from '../types/protocol';

const STATUS_META: Record<
  TaskStatus,
  { label: string; color: string; bg: string; icon: React.ElementType }
> = {
  running: {
    label: '运行中',
    color: 'var(--accent-blue)',
    bg: 'var(--accent-blue-soft)',
    icon: Layers,
  },
  queued: {
    label: '安全队列中',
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

export const TasksPage: React.FC = () => {
  const { state, client, setPage, setSelectedWorkbenchModelId } = useStudio();
  const [tab, setTab] = useState<'all' | 'blocked' | 'gallery'>('all');

  const tasks = state.tasks;
  const blockedTasks = tasks.filter((t) => t.status === 'blocked');
  const artifacts = tasks.filter((t) => Boolean(t.artifact));

  const visibleTasks = tab === 'blocked' ? blockedTasks : tasks;

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            所有任务记录、实测显存峰值与防爆拦截审计
          </div>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight">任务队列与作品库</h1>
        </div>

        <div
          className="inline-flex items-center rounded-full p-1"
          style={{ backgroundColor: 'var(--bg-surface-2)' }}
        >
          {[
            { id: 'all', label: `全部任务 (${tasks.length})` },
            { id: 'blocked', label: `风险拦截审计 (${blockedTasks.length})` },
            { id: 'gallery', label: `成品画廊 (${artifacts.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as 'all' | 'blocked' | 'gallery')}
              className="rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all cursor-pointer"
              style={{
                backgroundColor: tab === item.id ? 'var(--bg-surface)' : 'transparent',
                color: tab === item.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: tab === item.id ? 'var(--shadow-card)' : 'none',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'gallery' ? (
        artifacts.length === 0 ? (
          <div className="surface-card flex flex-col items-center justify-center py-16 text-center">
            <ImageIcon className="h-7 w-7" style={{ color: 'var(--text-tertiary)' }} />
            <p className="mt-3 text-[14px] font-medium">暂无生图或生视频成品</p>
            <button
              type="button"
              onClick={() => setPage('workbench')}
              className="btn-primary mt-4 rounded-full px-4 py-2 text-[12.5px] font-medium cursor-pointer"
            >
              前往 AI 工作台生成
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {artifacts.map((t) => (
              <div key={t.id} className="surface-card overflow-hidden flex flex-col">
                {t.artifact?.previewDataUrl && (
                  <img
                    src={t.artifact.previewDataUrl}
                    alt={t.artifact.title}
                    className="h-48 w-full object-cover"
                  />
                )}
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold">{t.artifact?.title}</span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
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
                    className="mt-4 pt-3 flex items-center justify-between text-[11px] font-mono-num"
                    style={{
                      borderTop: '1px solid var(--border-subtle)',
                      color: 'var(--text-tertiary)',
                    }}
                  >
                    <span>
                      峰值显存 {t.peakVramGb ?? t.estimatedVramGb}G · 内存 {t.peakRamGb ?? t.estimatedRamGb}G
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedWorkbenchModelId(t.modelId);
                        setPage('workbench');
                      }}
                      className="font-sans font-medium cursor-pointer"
                      style={{ color: 'var(--accent-blue)' }}
                    >
                      复用模型
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {visibleTasks.length === 0 ? (
            <div className="surface-card py-14 text-center text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
              暂无相关记录
            </div>
          ) : (
            visibleTasks.map((t) => {
              const meta = STATUS_META[t.status];
              const Icon = meta.icon;
              return (
                <div key={t.id} className="surface-card p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{ backgroundColor: meta.bg, color: meta.color }}
                        >
                          <Icon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        <span className="text-[14px] font-semibold">{t.title}</span>
                        <span
                          className="font-mono-num text-[11.5px]"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
                          {t.modelName}
                        </span>
                      </div>

                      <p
                        className="mt-1.5 text-[12.5px] truncate"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {t.prompt}
                      </p>

                      {t.blockReason ? (
                        <div
                          className="mt-2.5 rounded-xl px-3 py-2 text-[12px]"
                          style={{
                            backgroundColor: 'var(--status-danger-soft)',
                            color: 'var(--status-danger)',
                          }}
                        >
                          拦截依据：{t.blockReason}
                        </div>
                      ) : (
                        <div
                          className="mt-2 flex flex-wrap items-center gap-3 text-[11.5px] font-mono-num"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
                          <span>{t.stepLabel}</span>
                          <span>·</span>
                          <span>
                            显存 {t.peakVramGb ? `实测 ${t.peakVramGb}G` : `预估 ${t.estimatedVramGb}G`}
                          </span>
                          <span>·</span>
                          <span>
                            内存 {t.peakRamGb ? `实测 ${t.peakRamGb}G` : `预估 ${t.estimatedRamGb}G`}
                          </span>
                          {t.speedMetric && (
                            <>
                              <span>·</span>
                              <span style={{ color: 'var(--text-primary)' }}>{t.speedMetric}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {(t.status === 'running' || t.status === 'queued') && (
                        <button
                          type="button"
                          onClick={() => client.cancelTask(t.id)}
                          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                          style={{
                            backgroundColor: 'var(--status-danger-soft)',
                            color: 'var(--status-danger)',
                          }}
                        >
                          <Square className="h-3 w-3" /> 中止
                        </button>
                      )}
                    </div>
                  </div>

                  {t.status === 'running' && (
                    <div
                      className="mt-3 h-1.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-surface-2)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${t.progressPct}%`,
                          backgroundColor: 'var(--accent-blue)',
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
