import {
  Box,
  CheckCircle2,
  Clock,
  Cloud,
  Cpu,
  Download,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  Orbit,
  Plus,
  Search,
  ShieldAlert,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { GaussianSplatViewer } from '../components/viewers/GaussianSplatViewer';
import { GlbViewer } from '../components/viewers/GlbViewer';
import { useStudio } from '../store/useStudioStore';
import type { AssetRecord, TaskStatus } from '../types/protocol';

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

const ASSET_KIND_META: Record<AssetRecord['kind'], { label: string; icon: React.ElementType }> = {
  glb: { label: '3D GLB', icon: Box },
  '3dgs': { label: '3D 高斯', icon: Orbit },
  image: { label: '图像', icon: ImageIcon },
  video: { label: '视频', icon: Film },
};

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function downloadJson(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const TasksPage: React.FC = () => {
  const { state, theme, client, setPage, pushToast } = useStudio();
  const [tab, setTab] = useState<'assets' | 'all' | 'completed' | 'blocked'>('assets');
  const [assetFilter, setAssetFilter] = useState<'all' | AssetRecord['kind']>('all');
  const [query, setQuery] = useState('');
  const [inspectingAsset, setInspectingAsset] = useState<AssetRecord | null>(null);

  const { tasks, assets } = state;
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const blockedTasks = tasks.filter((t) => t.status === 'blocked');

  const visibleAssets = useMemo(() => {
    return assets.filter((a) => {
      if (assetFilter !== 'all' && a.kind !== assetFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          a.title.toLowerCase().includes(q) ||
          a.modelName.toLowerCase().includes(q) ||
          (a.prompt || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [assets, assetFilter, query]);

  const visibleTasks = useMemo(() => {
    const base = tab === 'blocked' ? blockedTasks : tab === 'completed' ? completedTasks : tasks;
    if (!query.trim()) return base;
    const q = query.toLowerCase();
    return base.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.modelName.toLowerCase().includes(q) ||
        t.prompt.toLowerCase().includes(q)
    );
  }, [tab, tasks, blockedTasks, completedTasks, query]);

  const handleExportUe5 = (asset: AssetRecord) => {
    const bundle = client.exportAssetForUe5(asset.id);
    if (bundle) {
      downloadJson(bundle.filename, bundle.content);
      pushToast({
        tone: 'success',
        title: `已导出 UE5 资产包：${asset.title}`,
        detail: `包含 ${asset.kind === '3dgs' ? '完整 .ply 与坐标转换参数' : 'PBR GLB 与 Nanite 缩放参数'}。`,
      });
    }
  };

  return (
    <div className="mx-auto max-w-[1220px] px-5 py-9 sm:px-8 sm:py-12 space-y-6">
      {/* Editorial Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.03em]">
            多模态资产库与任务审计
          </h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            统一管理图片、视频、Hunyuan3D (GLB) 与 Brush 3D 高斯重建资产，支持沉浸预览与一键导出 UE5
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPage('workbench')}
          className="btn-primary inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          新建创作 / 重建任务
        </button>
      </div>

      {/* Primary Segmented Pill Tray + Search */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="pill-tray no-scrollbar flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto self-start">
          {(
            [
              { id: 'assets', label: '多模态资产库', count: assets.length },
              { id: 'all', label: '全部任务', count: tasks.length },
              { id: 'completed', label: '已完成', count: completedTasks.length },
              { id: 'blocked', label: '风险拦截', count: blockedTasks.length },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition-all cursor-pointer"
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
            placeholder="搜索资产、模型或提示词..."
            className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-[var(--text-tertiary)]"
          />
        </div>
      </div>

      {tab === 'assets' ? (
        <div className="space-y-5">
          {/* Sub-filter for Asset Modalities */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: '全部资产' },
                { id: 'glb', label: '3D 模型 (GLB)' },
                { id: '3dgs', label: '3D 高斯 (3DGS)' },
                { id: 'image', label: '概念图像' },
                { id: 'video', label: '视频片段' },
              ] as const
            ).map((f) => {
              const active = assetFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAssetFilter(f.id)}
                  className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium cursor-pointer transition-all ${
                    active ? 'btn-primary' : 'btn-tactile'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {visibleAssets.length === 0 ? (
            <div className="surface-card flex flex-col items-center justify-center py-16 text-center">
              <Box className="h-7 w-7" style={{ color: 'var(--text-tertiary)' }} />
              <p className="mt-3 text-[14px] font-medium">暂无匹配的资产</p>
              <button
                type="button"
                onClick={() => setPage('workbench')}
                className="btn-primary mt-4 rounded-[10px] px-4 py-2 text-[12.5px] font-medium cursor-pointer"
              >
                前往工作台生成
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {visibleAssets.map((asset) => {
                const kindMeta = ASSET_KIND_META[asset.kind];
                const KindIcon = kindMeta.icon;
                const isCloud =
                  asset.computeSource === 'cloud-api' || asset.computeSource === 'cloud-comfyui';
                return (
                  <div
                    key={asset.id}
                    className="surface-card group overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div
                      className="relative h-48 w-full overflow-hidden cursor-pointer"
                      onClick={() => setInspectingAsset(asset)}
                    >
                      {asset.thumbnailUrl ? (
                        <img
                          src={asset.thumbnailUrl}
                          alt={asset.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div
                          className="flex h-full w-full flex-col items-center justify-center gap-2.5 px-4 text-center transition-transform duration-300 group-hover:scale-[1.02]"
                          style={{
                            background:
                              'radial-gradient(circle at 30% 20%, #2a2f3a 0%, #15171c 62%, #0e1014 100%)',
                          }}
                        >
                          <div
                            className="flex h-12 w-12 items-center justify-center rounded-2xl"
                            style={{
                              backgroundColor: 'rgba(255,255,255,0.08)',
                              border: '1px solid rgba(255,255,255,0.14)',
                              color: '#f2f3f5',
                            }}
                          >
                            <KindIcon className="h-5 w-5" />
                          </div>
                          <div>
                            <div className="text-[12px] font-medium" style={{ color: '#e5e7eb' }}>
                              {asset.kind === '3dgs'
                                ? '点击进入 WebGL 高斯场'
                                : asset.kind === 'glb'
                                  ? '点击进入 Three.js 3D 视口'
                                  : '点击查看资产详情'}
                            </div>
                            <div
                              className="mt-0.5 font-mono-num text-[10.5px]"
                              style={{ color: '#9ca3af' }}
                            >
                              {asset.modelName} · {asset.metrics.fileSizeMb} MB
                            </div>
                          </div>
                        </div>
                      )}
                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span className="badge-obsidian-alert inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium">
                          <KindIcon className="h-3 w-3" />
                          <span>{kindMeta.label}</span>
                        </span>
                      </div>
                      <div className="absolute top-3 right-3">
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium backdrop-blur-md"
                          style={{
                            backgroundColor: 'rgba(17,19,23,0.72)',
                            color: '#f2f3f5',
                            border: '1px solid rgba(255,255,255,0.14)',
                          }}
                        >
                          {isCloud ? <Cloud className="h-2.5 w-2.5" /> : <Cpu className="h-2.5 w-2.5" />}
                          <span>{isCloud ? 'Cloud' : '4070 Ti'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[14.5px] font-semibold leading-snug">{asset.title}</h3>
                        </div>
                        <p
                          className="mt-1.5 line-clamp-2 text-[12px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {asset.prompt && asset.prompt.trim() !== asset.title.trim()
                            ? asset.prompt
                            : `${asset.modelName} · ${kindMeta.label} 资产`}
                        </p>
                      </div>

                      <div className="space-y-3">
                        <div
                          className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono-num"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
                          <span>
                            {asset.metrics.splatCount
                              ? `${(asset.metrics.splatCount / 1000).toFixed(0)}K splats`
                              : asset.metrics.polyCount
                                ? `${(asset.metrics.polyCount / 1000).toFixed(1)}K tris`
                                : asset.metrics.resolution || 'HD'}
                            {' · '}
                            {asset.metrics.fileSizeMb} MB
                          </span>
                          <span>{fmtTime(asset.createdAt)}</span>
                        </div>

                        <div
                          className="pt-3 flex items-center gap-2"
                          style={{ borderTop: '1px solid var(--border-subtle)' }}
                        >
                          <button
                            type="button"
                            onClick={() => setInspectingAsset(asset)}
                            className="btn-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-[10px] py-2 text-[12px] font-medium cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>
                              {asset.kind === 'glb' || asset.kind === '3dgs'
                                ? '沉浸 3D 预览'
                                : '查看大图'}
                            </span>
                          </button>

                          {asset.ue5ExportReady && (
                            <button
                              type="button"
                              onClick={() => handleExportUe5(asset)}
                              className="btn-tactile inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-medium cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>UE5</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Hairline Clean Data Table */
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
                  <th className="py-3 px-3 font-medium">模型 / 来源</th>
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
                        <td
                          className="py-3.5 px-3 font-mono-num whitespace-nowrap"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {t.modelName}
                        </td>
                        <td
                          className="py-3.5 px-3 font-mono-num whitespace-nowrap"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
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
                            <div
                              className="truncate text-[12px]"
                              style={{ color: 'var(--status-danger)' }}
                              title={t.blockReason}
                            >
                              {t.blockReason}
                            </div>
                          ) : (
                            <div
                              className="truncate text-[12px]"
                              style={{ color: 'var(--text-secondary)' }}
                              title={t.prompt}
                            >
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

      {/* Immersive 3D / 3DGS / Image Asset Inspector Modal */}
      {inspectingAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          onClick={() => setInspectingAsset(null)}
        >
          <div
            className="surface-card w-full max-w-4xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between gap-3 px-6 py-4"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div>
                <h2 className="text-[16px] font-semibold">{inspectingAsset.title}</h2>
                <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                  {inspectingAsset.modelName} ·{' '}
                  {inspectingAsset.computeSource === 'local-4070ti'
                    ? '本地 RTX 4070 Ti 12GB'
                    : '云端按量算力兜底'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingAsset(null)}
                className="btn-tactile flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {inspectingAsset.kind === 'glb' ? (
                <GlbViewer
                  url={inspectingAsset.previewUrl}
                  preset={inspectingAsset.proceduralPreset || 'audio-console'}
                  theme={theme}
                  polyCount={inspectingAsset.metrics.polyCount}
                  className="h-[420px]"
                />
              ) : inspectingAsset.kind === '3dgs' ? (
                <GaussianSplatViewer
                  url={inspectingAsset.previewUrl}
                  preset={inspectingAsset.proceduralPreset || 'courtyard-splat'}
                  splatCount={inspectingAsset.metrics.splatCount}
                  fileSizeMb={inspectingAsset.metrics.fileSizeMb}
                  className="h-[420px]"
                />
              ) : (
                <img
                  src={inspectingAsset.previewUrl || inspectingAsset.thumbnailUrl}
                  alt={inspectingAsset.title}
                  className="max-h-[420px] w-full rounded-2xl object-cover"
                />
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono-num">
                  <span className="surface-panel px-3 py-1.5">
                    体积 {inspectingAsset.metrics.fileSizeMb} MB
                  </span>
                  {inspectingAsset.metrics.polyCount && (
                    <span className="surface-panel px-3 py-1.5">
                      三角面 {(inspectingAsset.metrics.polyCount / 1000).toFixed(1)}K
                    </span>
                  )}
                  {inspectingAsset.metrics.splatCount && (
                    <span className="surface-panel px-3 py-1.5">
                      高斯点数 {(inspectingAsset.metrics.splatCount / 1000).toFixed(0)}K
                    </span>
                  )}
                  <span className="surface-panel px-3 py-1.5">
                    峰值显存 {inspectingAsset.metrics.peakVramGb ?? 0} GB
                  </span>
                </div>

                {inspectingAsset.ue5ExportReady && (
                  <button
                    type="button"
                    onClick={() => handleExportUe5(inspectingAsset)}
                    className="btn-primary inline-flex items-center gap-2 rounded-[10px] px-4 py-2 text-[12.5px] font-medium cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>一键导出给 UE5</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
