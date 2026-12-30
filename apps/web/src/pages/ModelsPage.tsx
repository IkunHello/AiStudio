import {
  ArrowUpRight,
  LayoutGrid,
  List,
  Power,
  PowerOff,
  Search,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { VramBar } from '../components/shared/VramBar';
import { useStudio } from '../store/useStudioStore';
import type { GuardCheckResult, ModelCategory, ModelProfile } from '../types/protocol';

function getBlockLabel(guard: GuardCheckResult): string {
  const code = guard.blockers[0]?.code;
  switch (code) {
    case 'VRAM_OVERFLOW':
      return '显存不足';
    case 'RAM_OVERFLOW':
      return '内存不足';
    case 'THERMAL_TRIP':
      return '高温熔断';
    case 'GAME_MODE_ACTIVE':
      return '防打扰中';
    case 'EXCLUSIVE_GPU_BUSY':
      return '显卡占用';
    case 'HOST_OFFLINE':
      return '节点离线';
    default:
      return '门禁拦截';
  }
}

const MONOGRAMS: Record<string, string> = {
  'deepseek-chat-cloud': 'DS',
  'qwen-plus-cloud': 'QP',
  'qwen3-14b-q4': 'Q3',
  'qwen3-8b-q8': 'Q8',
  'qwen3-30b-a3b-moe': '30B',
  'gemma4-12b-q4': 'G4',
  'deepseek-r1-14b': 'R1',
  'z-image-turbo': 'ZI',
  'hidream-o1-fp8': 'HD',
  'flux1-schnell-nf4': 'FX',
  'qwen-image-edit': 'QI',
  'ltx-2-distilled': 'LX',
  'wan22-ti2v-5b': 'W5',
  'wan22-14b-i2v': 'W14',
  'runninghub-wan-cloud': 'RW',
  'hunyuan3d-v2': 'H3D',
  'runninghub-hunyuan3d-cloud': 'C3D',
  'brush-3dgs': 'BR',
  'gsplat-cuda': 'GS',
  'sensevoice-edge-tts': 'SV',
  'whisper-v3-turbo': 'WS',
};

export const ModelsPage: React.FC = () => {
  const { state, client, setPage, setSelectedWorkbenchModelId, pushToast } = useStudio();
  const { hardware, models, policy } = state;

  const [filter, setFilter] = useState<'all' | ModelCategory>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const vramSafeLimit = Number((hardware.gpu.vramTotalGb - policy.vramSafetyMarginGb).toFixed(1));
  const loadedModels = models.filter(
    (m) => m.loaded && m.vramBaseGb > 0 && m.computeSource !== 'cloud-api' && m.computeSource !== 'cloud-comfyui'
  );

  const counts = useMemo(
    () => ({
      all: models.length,
      text: models.filter((m) => m.category === 'text').length,
      image: models.filter((m) => m.category === 'image').length,
      video: models.filter((m) => m.category === 'video').length,
      '3d': models.filter((m) => m.category === '3d').length,
      '3dgs': models.filter((m) => m.category === '3dgs').length,
      audio: models.filter((m) => m.category === 'audio').length,
    }),
    [models]
  );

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

  const handleLoad = (m: ModelProfile) => {
    const res = client.loadModel(m.id);
    if (!res.ok) {
      pushToast({
        tone: 'danger',
        title: `防爆门禁禁止加载 ${m.name}`,
        detail: res.reason,
      });
      return;
    }
    pushToast({
      tone: 'success',
      title: `已加载 ${m.name} 至 4070 Ti 显存`,
      detail: `占用约 ${m.vramBaseGb} GB 显存，现在可在工作台极速调用。`,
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
    <div className="mx-auto max-w-[1220px] px-5 py-9 sm:px-8 sm:py-12 space-y-6">
      {/* Header (Reference Screenshot 4 "Teams" style) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.03em]">模型库</h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            面向 {hardware.gpu.name.replace('NVIDIA GeForce ', '')} {hardware.gpu.vramTotalGb}GB +{' '}
            {Math.round(hardware.memory.totalGb)}GB RAM 精选的本地与云端模型目录及显存槽位管理
          </p>
        </div>

        <div className="flex items-center gap-2">
          {loadedModels.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const n = client.unloadAllIdleModels();
                pushToast({
                  tone: 'success',
                  title: n > 0 ? `已释放 ${n} 个空闲模型显存` : '当前没有可释放的空闲模型',
                });
              }}
              className="btn-primary inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空空闲显存
            </button>
          )}
        </div>
      </div>

      {/* Compact Live VRAM Strip */}
      <div className="surface-card px-5 py-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
          <span className="font-semibold">
            当前显存槽位：
            <span className="font-mono-num ml-1">
              {hardware.gpu.vramUsedGb.toFixed(1)} / {hardware.gpu.vramTotalGb} GB
            </span>
          </span>
          <span style={{ color: 'var(--text-tertiary)' }} className="text-[12px]">
            已驻留 {loadedModels.length} 个显存模型 · 加载新模型自动触发防爆检查
          </span>
        </div>
        <VramBar gpu={hardware.gpu} safeLimitGb={vramSafeLimit} />
      </div>

      {/* Segmented Count Filter Tray + Search + Grid/List Toggle (Exact Reference Screenshot 4 Toolbar) */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="pill-tray no-scrollbar flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto self-start">
          {(
            [
              { id: 'all', label: '全部', count: counts.all },
              { id: 'text', label: '生文', count: counts.text },
              { id: 'image', label: '生图', count: counts.image },
              { id: 'video', label: '生视频', count: counts.video },
              { id: '3d', label: '3D', count: counts['3d'] },
              { id: '3dgs', label: '3DGS', count: counts['3dgs'] },
              { id: 'audio', label: '语音', count: counts.audio },
            ] as const
          ).map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                <span>{t.label}</span>
                <span
                  className="font-mono-num rounded-md px-1.5 py-0.2 text-[10.5px]"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                    color: 'var(--text-tertiary)',
                  }}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex flex-1 md:w-56 items-center gap-2 rounded-[10px] px-3 py-2"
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
              placeholder="搜索模型、架构或引擎..."
              className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-[var(--text-tertiary)]"
            />
          </div>

          <div className="pill-tray inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="网格视图"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] cursor-pointer"
              style={{
                backgroundColor: viewMode === 'grid' ? 'var(--bg-surface)' : 'transparent',
                color: viewMode === 'grid' ? 'var(--text-primary)' : 'var(--text-tertiary)',
                boxShadow: viewMode === 'grid' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              title="列表视图"
              className="flex h-7 w-7 items-center justify-center rounded-[8px] cursor-pointer"
              style={{
                backgroundColor: viewMode === 'table' ? 'var(--bg-surface)' : 'transparent',
                color: viewMode === 'table' ? 'var(--text-primary)' : 'var(--text-tertiary)',
                boxShadow: viewMode === 'table' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* View Mode 1: Centered Tactile Squircle Cards Grid (Exact Screenshot 4 Aesthetic!) */}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((m) => {
            const loadGuard = client.checkGuard({ actionType: 'load-model', modelId: m.id });
            const code = MONOGRAMS[m.id] || m.name.slice(0, 2).toUpperCase();
            const isCloud = m.computeSource === 'cloud-api' || m.computeSource === 'cloud-comfyui';
            const isCpuOnly = !isCloud && m.vramBaseGb === 0;

            return (
              <div
                key={m.id}
                className="surface-card group relative p-5 flex flex-col items-center text-center transition-all hover:border-[var(--border-strong)]"
              >
                {/* Top-right Star indicator for optimal / loaded models */}
                {(m.loaded || m.fitRating === 'optimal') && (
                  <div
                    className="absolute top-3.5 right-3.5"
                    title={m.loaded ? '已就绪 / 驻留' : '12GB 显存高度推荐'}
                  >
                    <Star
                      className="h-3.5 w-3.5"
                      fill={m.loaded ? 'currentColor' : 'none'}
                      style={{ color: m.loaded ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                    />
                  </div>
                )}

                {/* Centered Glossy Black Squircle Monogram */}
                <div className="squircle-badge mt-1 flex h-11 w-11 items-center justify-center text-[13px] font-bold tracking-tight">
                  {code}
                </div>

                {/* Title & Quant Subtitle */}
                <h3 className="mt-3.5 text-[14.5px] font-semibold tracking-tight">{m.name}</h3>
                <div
                  className="mt-0.5 text-[11.5px] font-mono-num"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  {m.engine} · {m.quantization}
                </div>

                <p
                  className="mt-2.5 line-clamp-2 text-[11.5px] leading-relaxed min-h-[34px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {m.fitLabel} · {m.estimatedSpeed}
                </p>

                {/* 3 Signature Bottom Micro-Pills (matches "Active | 33 Total | 12 Scheduled") */}
                <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-[10.5px] font-medium">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5"
                    style={{
                      backgroundColor: m.loaded ? 'var(--status-safe-soft)' : 'var(--bg-surface-2)',
                      color: m.loaded ? 'var(--status-safe)' : 'var(--text-secondary)',
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: m.loaded
                          ? 'var(--status-safe-dot)'
                          : 'var(--text-tertiary)',
                      }}
                    />
                    {isCloud
                      ? '云端就绪'
                      : isCpuOnly
                        ? 'CPU 常驻'
                        : m.loaded
                          ? '显存驻留'
                          : m.installed
                            ? '就绪'
                            : '待接入'}
                  </span>

                  <span
                    className="font-mono-num rounded-full px-2 py-0.5"
                    style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
                  >
                    {isCloud ? m.costHint || '按量 API' : `${m.vramBaseGb}G 显存`}
                  </span>

                  <span
                    className="font-mono-num rounded-full px-2 py-0.5"
                    style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
                  >
                    {m.ramBaseGb === 0 ? '0G 占用' : `${m.ramBaseGb}G 内存`}
                  </span>
                </div>

                {/* Clean Action Row */}
                <div
                  className="mt-4 pt-3.5 flex w-full items-center justify-center gap-2"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  {isCloud ? (
                    <span
                      className="flex-1 rounded-[9px] py-1.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      免加载 · 零显存
                    </span>
                  ) : isCpuOnly ? (
                    <span
                      className="flex-1 rounded-[9px] py-1.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      CPU 常驻 · 零显存
                    </span>
                  ) : m.loaded ? (
                    <button
                      type="button"
                      onClick={() => handleUnload(m)}
                      className="btn-tactile flex-1 inline-flex items-center justify-center gap-1 rounded-[9px] py-1.5 text-[11.5px] font-medium cursor-pointer"
                    >
                      <PowerOff className="h-3 w-3" /> 卸载
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleLoad(m)}
                      title={loadGuard.allowed ? '加载至显存' : loadGuard.blockers[0]?.detail}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-[9px] py-1.5 text-[11.5px] font-medium cursor-pointer transition-colors"
                      style={{
                        backgroundColor: loadGuard.allowed
                          ? 'var(--bg-surface-2)'
                          : 'var(--status-danger-soft)',
                        color: loadGuard.allowed ? 'var(--text-primary)' : 'var(--status-danger)',
                      }}
                    >
                      {loadGuard.allowed ? (
                        <>
                          <Power className="h-3 w-3" /> 加载
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-3 w-3" /> {getBlockLabel(loadGuard)}
                        </>
                      )}
                    </button>
                  )}

                  {m.category !== 'audio' && (
                    <button
                      type="button"
                      onClick={() => handleUseInWorkbench(m)}
                      className="btn-primary flex-1 inline-flex items-center justify-center gap-1 rounded-[9px] py-1.5 text-[11.5px] font-medium cursor-pointer"
                    >
                      使用 <ArrowUpRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* View Mode 2: Hairline Clean Table */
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
                  <th className="py-3 pl-5 pr-3 font-medium">模型名称</th>
                  <th className="py-3 px-3 font-medium">引擎 / 量化</th>
                  <th className="py-3 px-3 font-medium">定位</th>
                  <th className="py-3 px-3 font-medium text-right">预计显存</th>
                  <th className="py-3 px-3 font-medium text-right">预计内存</th>
                  <th className="py-3 px-3 font-medium">状态</th>
                  <th className="py-3 pl-3 pr-5 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {filtered.map((m) => {
                  const loadGuard = client.checkGuard({ actionType: 'load-model', modelId: m.id });
                  const code = MONOGRAMS[m.id] || m.name.slice(0, 2).toUpperCase();
                  const isCloud =
                    m.computeSource === 'cloud-api' || m.computeSource === 'cloud-comfyui';
                  const isCpuOnly = !isCloud && m.vramBaseGb === 0;
                  return (
                    <tr
                      key={m.id}
                      className="transition-colors hover:bg-[var(--bg-table-hover)]"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <div className="squircle-badge flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[10px] font-bold">
                            {code}
                          </div>
                          <div>
                            <div className="font-semibold">{m.name}</div>
                            <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                              {m.estimatedSpeed}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                        {m.engine} · {m.quantization}
                      </td>
                      <td className="py-3 px-3" style={{ color: 'var(--text-secondary)' }}>
                        {m.fitLabel}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold">
                        {isCloud ? '0 GB (云端)' : `${m.vramBaseGb} GB`}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                        {m.ramBaseGb} GB
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: m.loaded ? 'var(--status-safe-soft)' : 'var(--bg-surface-2)',
                            color: m.loaded ? 'var(--status-safe)' : 'var(--text-secondary)',
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor: m.loaded
                                ? 'var(--status-safe-dot)'
                                : 'var(--text-tertiary)',
                            }}
                          />
                          {isCloud
                            ? '云端就绪'
                            : isCpuOnly
                              ? 'CPU 常驻'
                              : m.loaded
                                ? '显存驻留'
                                : m.installed
                                  ? '就绪'
                                  : '待接入'}
                        </span>
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isCloud ? (
                            <span
                              className="rounded-lg px-2.5 py-1 text-[11px]"
                              style={{
                                backgroundColor: 'var(--bg-surface-2)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              免加载
                            </span>
                          ) : isCpuOnly ? (
                            <span
                              className="rounded-lg px-2.5 py-1 text-[11px]"
                              style={{
                                backgroundColor: 'var(--bg-surface-2)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              CPU 常驻
                            </span>
                          ) : m.loaded ? (
                            <button
                              type="button"
                              onClick={() => handleUnload(m)}
                              className="btn-tactile rounded-lg px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                            >
                              卸载
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleLoad(m)}
                              title={loadGuard.allowed ? '加载至显存' : loadGuard.blockers[0]?.detail}
                              className="rounded-lg px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                              style={{
                                backgroundColor: loadGuard.allowed
                                  ? 'var(--bg-surface-2)'
                                  : 'var(--status-danger-soft)',
                                color: loadGuard.allowed ? 'var(--text-primary)' : 'var(--status-danger)',
                              }}
                            >
                              {loadGuard.allowed ? '加载' : getBlockLabel(loadGuard)}
                            </button>
                          )}
                          {m.category !== 'audio' && (
                            <button
                              type="button"
                              onClick={() => handleUseInWorkbench(m)}
                              className="btn-primary rounded-lg px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                            >
                              使用
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
