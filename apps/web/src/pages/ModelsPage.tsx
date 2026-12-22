import {
  ArrowUpRight,
  Cpu,
  Download,
  HardDrive,
  Power,
  PowerOff,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { VramBar } from '../components/shared/VramBar';
import { useStudio } from '../store/useStudioStore';
import type { ModelCategory, ModelProfile } from '../types/protocol';

const FILTER_TABS: { id: 'all' | ModelCategory; label: string }[] = [
  { id: 'all', label: '全部推荐' },
  { id: 'text', label: '生文 / 编程 / 视觉' },
  { id: 'image', label: 'AI 生图' },
  { id: 'video', label: 'AI 生视频' },
  { id: 'audio', label: '语音 / 工具' },
];

export const ModelsPage: React.FC = () => {
  const { state, client, setPage, setSelectedWorkbenchModelId, pushToast } = useStudio();
  const { hardware, models, policy } = state;

  const [filter, setFilter] = useState<'all' | ModelCategory>('all');
  const [query, setQuery] = useState('');

  const vramSafeLimit = Number((hardware.gpu.vramTotalGb - policy.vramSafetyMarginGb).toFixed(1));

  const filtered = useMemo(() => {
    return models.filter((m) => {
      if (filter !== 'all' && m.category !== filter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.family.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [models, filter, query]);

  const loadedModels = models.filter((m) => m.loaded);

  const handleLoad = (m: ModelProfile) => {
    const res = client.loadModel(m.id);
    if (!res.ok) {
      pushToast({
        tone: 'danger',
        title: `禁止加载 ${m.name}`,
        detail: res.reason,
      });
      return;
    }
    pushToast({
      tone: 'success',
      title: `已加载 ${m.name} 至显存`,
      detail: `预计占用 ${m.vramBaseGb} GB 显存，现在可在工作台极速调用。`,
    });
  };

  const handleUnload = (m: ModelProfile) => {
    client.unloadModel(m.id);
    pushToast({
      tone: 'info',
      title: `已卸载 ${m.name}`,
      detail: `已释放约 ${m.vramBaseGb} GB 显存。`,
    });
  };

  const handleUseInWorkbench = (m: ModelProfile) => {
    setSelectedWorkbenchModelId(m.id);
    setPage('workbench');
  };

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            RTX 4070 Ti 12GB · 64GB RAM 专属适配目录（接口预留模式）
          </div>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight">模型中心与显存槽位</h1>
        </div>

        {loadedModels.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const n = client.unloadAllIdleModels();
              pushToast({
                tone: 'success',
                title: n > 0 ? `已释放 ${n} 个空闲模型显存` : '没有可释放的空闲模型',
              });
            }}
            className="btn-ghost inline-flex items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-medium cursor-pointer"
            style={{ border: '1px solid var(--border-subtle)' }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            一键清空空闲显存
          </button>
        )}
      </div>

      {/* Live VRAM Slot Bar */}
      <div className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4" style={{ color: 'var(--text-tertiary)' }} />
            <span className="text-[13.5px] font-semibold">当前显存槽位占用</span>
            <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
              （加载新模型前自动执行 Resource Guard 防爆检查）
            </span>
          </div>
          <span className="font-mono-num text-[13px] font-semibold">
            {hardware.gpu.vramUsedGb.toFixed(1)} / {hardware.gpu.vramTotalGb} GB
          </span>
        </div>
        <VramBar gpu={hardware.gpu} safeLimitGb={vramSafeLimit} />
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_TABS.map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className="rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--action-bg)' : 'var(--bg-surface)',
                  color: active ? 'var(--action-text)' : 'var(--text-secondary)',
                  border: `1px solid ${active ? 'transparent' : 'var(--border-subtle)'}`,
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div
          className="flex items-center gap-2 rounded-full px-3.5 py-2 sm:w-64"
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
            placeholder="搜索模型名称或特性..."
            className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-[var(--text-tertiary)]"
          />
        </div>
      </div>

      {/* Model Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((m) => {
          const loadGuard = client.checkGuard({ actionType: 'load-model', modelId: m.id });
          const fitBadgeStyle =
            m.fitRating === 'optimal'
              ? { bg: 'var(--status-safe-soft)', color: 'var(--status-safe)' }
              : m.fitRating === 'offload-64g'
                ? { bg: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }
                : { bg: 'var(--status-warn-soft)', color: 'var(--status-warn)' };

          return (
            <div
              key={m.id}
              className="surface-card p-5 flex flex-col justify-between transition-all hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[15.5px] font-semibold tracking-tight">{m.name}</h3>
                      {m.loaded && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                          style={{
                            backgroundColor: 'var(--status-safe-soft)',
                            color: 'var(--status-safe)',
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: 'var(--status-safe)' }}
                          />
                          驻留显存
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-1 flex items-center gap-2 text-[11.5px] font-mono-num"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      <span>{m.engine}</span>
                      <span>·</span>
                      <span>{m.quantization}</span>
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium"
                    style={{ backgroundColor: fitBadgeStyle.bg, color: fitBadgeStyle.color }}
                  >
                    {m.fitLabel}
                  </span>
                </div>

                <p
                  className="mt-3 text-[12.5px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {m.description}
                </p>

                {/* Resource Profile Box */}
                <div
                  className="surface-panel mt-4 grid grid-cols-3 gap-2 p-3 text-[11px] font-mono-num"
                >
                  <div>
                    <div style={{ color: 'var(--text-tertiary)' }}>预计显存</div>
                    <div className="mt-0.5 text-[12.5px] font-semibold">{m.vramBaseGb} GB</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-tertiary)' }}>预计内存</div>
                    <div className="mt-0.5 text-[12.5px] font-semibold">{m.ramBaseGb} GB</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-tertiary)' }}>参考速度</div>
                    <div className="mt-0.5 truncate text-[11.5px] font-medium">{m.estimatedSpeed}</div>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div
                className="mt-4 pt-3.5 flex items-center justify-between gap-2"
                style={{ borderTop: '1px solid var(--border-subtle)' }}
              >
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-mono-num"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  <HardDrive className="h-3 w-3" />
                  {m.diskSizeGb} GB
                  {!m.installed && ' · 待接入'}
                </span>

                <div className="flex items-center gap-2">
                  {m.loaded ? (
                    <button
                      type="button"
                      onClick={() => handleUnload(m)}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <PowerOff className="h-3.5 w-3.5" />
                      卸载
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleLoad(m)}
                      title={loadGuard.allowed ? '加载模型至显存' : loadGuard.blockers[0]?.detail}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium cursor-pointer transition-all"
                      style={{
                        backgroundColor: loadGuard.allowed
                          ? 'var(--bg-surface-2)'
                          : 'var(--status-danger-soft)',
                        color: loadGuard.allowed ? 'var(--text-primary)' : 'var(--status-danger)',
                        border: `1px solid ${
                          loadGuard.allowed ? 'var(--border-subtle)' : 'rgba(248,113,113,0.3)'
                        }`,
                      }}
                    >
                      {loadGuard.allowed ? (
                        m.installed ? (
                          <>
                            <Power className="h-3.5 w-3.5" />
                            加载
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" />
                            模拟加载
                          </>
                        )
                      ) : (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5" />
                          显存不足
                        </>
                      )}
                    </button>
                  )}

                  {m.category !== 'audio' && (
                    <button
                      type="button"
                      onClick={() => handleUseInWorkbench(m)}
                      className="btn-primary inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                    >
                      <span>使用</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
