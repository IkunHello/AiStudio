import {
  ArrowUp,
  Film,
  Image as ImageIcon,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GuardVerdictCard } from '../components/shared/GuardVerdictCard';
import { VramBar } from '../components/shared/VramBar';
import { useStudio } from '../store/useStudioStore';
import type { GuardSuggestion, ModelCategory } from '../types/protocol';

const CATEGORY_TABS: { id: ModelCategory; label: string; icon: React.ElementType }[] = [
  { id: 'text', label: '生文对话', icon: MessageSquare },
  { id: 'image', label: 'AI 生图', icon: ImageIcon },
  { id: 'video', label: 'AI 生视频', icon: Film },
];

const QUICK_PROMPTS: Record<'text' | 'image' | 'video', string[]> = {
  text: [
    '帮我对比 Qwen3-14B 和 Qwen3-30B-A3B MoE 在 12G 显存 + 64G 内存下的实战取舍',
    '写一段 Python 代码，通过 pynvml 读取 RTX 4070 Ti 显存与占用进程',
    '如何防止本地生图与大模型推理同时运行导致 CUDA OOM？',
  ],
  image: [
    '极简主义混凝土美术馆室内，清晨柔和斜射光束，建筑摄影，质感细腻',
    '磨砂铝合金与黑曜石材质的工业设计音频控制台，棚拍柔光，8k',
    'Dieter Rams 风格极简桌面 AI 算力主机渲染图，纯白浅灰高级质感',
  ],
  video: [
    '航拍镜头缓缓掠过晨雾缭绕的松林湖面，电影级胶片色调，自然风动',
    '雨后霓虹东京小巷，镜头贴近湿润地面缓慢推进，真实水面反射光影',
  ],
};

export const WorkbenchPage: React.FC = () => {
  const {
    state,
    client,
    pushToast,
    selectedWorkbenchModelId,
    setSelectedWorkbenchModelId,
  } = useStudio();
  const { hardware, models, chatMessages, tasks, policy } = state;

  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedWorkbenchModelId) || models[0],
    [models, selectedWorkbenchModelId]
  );

  const [category, setCategory] = useState<ModelCategory>(
    selectedModel.category === 'audio' ? 'text' : selectedModel.category
  );
  const [prompt, setPrompt] = useState('');
  const [inspectorOpen, setInspectorOpen] = useState(true);

  const [contextLength, setContextLength] = useState(8192);
  const [resolution, setResolution] = useState('1024x1024');
  const [steps, setSteps] = useState(8);
  const [durationSec, setDurationSec] = useState(5);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selectedModel && selectedModel.category !== 'audio' && selectedModel.category !== category) {
      setCategory(selectedModel.category);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkbenchModelId]);

  const categoryModels = useMemo(
    () => models.filter((m) => m.category === category),
    [models, category]
  );

  const activeModel = useMemo(() => {
    const match = categoryModels.find((m) => m.id === selectedWorkbenchModelId);
    return match || categoryModels[0];
  }, [categoryModels, selectedWorkbenchModelId]);

  useEffect(() => {
    if (category === 'text') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, category]);

  const currentParams = useMemo(() => {
    if (category === 'text') return { contextLength };
    if (category === 'image') return { resolution, steps };
    return { durationSec, resolution: '960x540' };
  }, [category, contextLength, resolution, steps, durationSec]);

  const guard = useMemo(
    () =>
      client.checkGuard({
        actionType: 'run-task',
        modelId: activeModel.id,
        taskCategory: category,
        params: currentParams,
      }),
    [client, activeModel.id, category, currentParams, hardware, policy, models]
  );

  const activeMediaTask = useMemo(
    () => tasks.find((t) => t.category === category && (t.status === 'running' || t.status === 'queued')),
    [tasks, category]
  );

  const latestMediaArtifact = useMemo(
    () => tasks.find((t) => t.category === category && t.artifact)?.artifact,
    [tasks, category]
  );

  const runningTextTask = useMemo(
    () => tasks.find((t) => t.category === 'text' && t.status === 'running'),
    [tasks]
  );

  const handleCategorySwitch = (next: ModelCategory) => {
    setCategory(next);
    const first = models.find((m) => m.category === next);
    if (first) setSelectedWorkbenchModelId(first.id);
  };

  const handleApplySuggestion = (s: GuardSuggestion) => {
    if (s.action === 'unload-model' && s.targetModelId) {
      const m = models.find((x) => x.id === s.targetModelId);
      client.unloadModel(s.targetModelId);
      pushToast({
        tone: 'success',
        title: `已卸载 ${m?.name || '模型'}`,
        detail: `已释放约 ${s.freedVramGb?.toFixed(1)} GB 显存，现在可以安全执行。`,
      });
    } else if (s.action === 'switch-queue') {
      client.updatePolicy({ conflictMode: 'safe-queue' });
      pushToast({
        tone: 'info',
        title: '已切换为安全串行排队模式',
        detail: '新任务将自动排队，待当前任务彻底释放显存后执行。',
      });
    } else if (s.action === 'disable-game-mode') {
      client.updatePolicy({ gameMode: false });
      pushToast({ tone: 'info', title: '已关闭游戏防打扰模式' });
    } else if (s.action === 'select-lighter-model' && s.targetModelId) {
      setSelectedWorkbenchModelId(s.targetModelId);
      pushToast({ tone: 'info', title: '已切换至更轻量适配模型' });
    }
  };

  const handleSubmit = (overridePrompt?: string) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text) return;

    const res = client.submitTask({
      category,
      modelId: activeModel.id,
      prompt: text,
      params: currentParams,
    });

    if (!res.ok) {
      pushToast({
        tone: 'danger',
        title: '防爆门禁已拦截本次操作',
        detail: res.guard.blockers[0]?.title || '存在显存或温度风险，无法执行。',
      });
      return;
    }

    setPrompt('');
    if (res.guard.willQueue) {
      pushToast({
        tone: 'info',
        title: '已加入安全串行队列',
        detail: `${activeModel.name} 将在上一任务释放显存后自动启动。`,
      });
    }
  };

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1340px] gap-5 px-4 py-5 sm:px-7 overflow-hidden">
      {/* Left/Center: Floating White Editorial AI Canvas */}
      <div className="surface-card flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Sub-header with Tactile Pill Tray */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="pill-tray inline-flex items-center gap-0.5">
            {CATEGORY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleCategorySwitch(tab.id)}
                  className="inline-flex items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: active ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {category === 'text' && chatMessages.length > 0 && (
              <button
                type="button"
                onClick={() => client.clearChat()}
                className="btn-ghost inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">清空</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              className="btn-tactile inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium cursor-pointer"
            >
              {inspectorOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">门禁与参数</span>
            </button>
          </div>
        </div>

        {/* Main Scrollable Canvas Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
          {category === 'text' ? (
            <div className="mx-auto max-w-2xl space-y-6">
              {chatMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="icon-orb flex h-12 w-12 items-center justify-center">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <h2 className="mt-5 text-[22px] font-semibold tracking-tight">
                    今天想用 4070 Ti 做点什么？
                  </h2>
                  <p className="mt-2 max-w-md text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                    当前模型{' '}
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {activeModel.name}
                    </span>
                    （{activeModel.fitLabel}），右侧门禁实时守护显存与温度边界。
                  </p>
                  <div className="mt-6 grid w-full max-w-lg grid-cols-1 gap-2 text-left">
                    {QUICK_PROMPTS.text.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setPrompt(q)}
                        className="surface-panel px-4 py-3 text-[12.5px] transition-colors hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.role === 'user' ? (
                      <div
                        className="max-w-[82%] rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {msg.content}
                      </div>
                    ) : (
                      <div className="w-full space-y-2">
                        <div className="flex items-center gap-2 text-[11.5px]">
                          <span className="squircle-badge flex h-5 w-5 items-center justify-center rounded-[6px] text-[10px] font-bold">
                            K
                          </span>
                          <span className="font-semibold">{msg.modelName || activeModel.name}</span>
                          {msg.streaming && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                              style={{
                                backgroundColor: 'var(--bg-surface-2)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              本地流式生成中…
                            </span>
                          )}
                        </div>
                        <div className="pl-7 text-[14px] leading-[1.7] whitespace-pre-wrap">
                          {msg.content || '...'}
                          {msg.streaming && (
                            <span
                              className="ml-1 inline-block h-3.5 w-1.5 animate-pulse align-middle rounded-xs"
                              style={{ backgroundColor: 'var(--text-primary)' }}
                            />
                          )}
                        </div>
                        {msg.metrics && !msg.streaming && (
                          <div
                            className="pl-7 flex flex-wrap items-center gap-3 text-[11px] font-mono-num"
                            style={{ color: 'var(--text-tertiary)' }}
                          >
                            <span>首字 {msg.metrics.ttftMs}ms</span>
                            <span>·</span>
                            <span>{msg.metrics.tokensPerSec} tok/s</span>
                            <span>·</span>
                            <span>显存 {msg.metrics.vramUsedGb.toFixed(1)} GB</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>
          ) : (
            <div className="mx-auto max-w-2xl space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[19px] font-semibold tracking-tight">
                    {category === 'image' ? 'AI 生图画布' : 'AI 短视频画布'}
                  </h2>
                  <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                    {activeModel.name} · {activeModel.quantization} · {activeModel.estimatedSpeed}
                  </p>
                </div>
                <span
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
                >
                  {activeModel.fitLabel}
                </span>
              </div>

              {activeMediaTask && (
                <div className="surface-panel p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold">{activeMediaTask.title}</span>
                    <button
                      type="button"
                      onClick={() => client.cancelTask(activeMediaTask.id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--status-danger-soft)',
                        color: 'var(--status-danger)',
                      }}
                    >
                      <Square className="h-3 w-3" /> 中止
                    </button>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${activeMediaTask.progressPct}%`,
                        backgroundColor: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div
                    className="flex items-center justify-between text-[12px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span>{activeMediaTask.stepLabel}</span>
                    <span className="font-mono-num font-semibold">{activeMediaTask.progressPct}%</span>
                  </div>
                </div>
              )}

              {latestMediaArtifact?.previewDataUrl ? (
                <div
                  className="overflow-hidden rounded-2xl"
                  style={{ border: '1px solid var(--border-subtle)' }}
                >
                  <img
                    src={latestMediaArtifact.previewDataUrl}
                    alt={latestMediaArtifact.title}
                    className="w-full object-cover max-h-[340px]"
                  />
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    style={{ backgroundColor: 'var(--bg-table-head)' }}
                  >
                    <div className="text-[13px] font-semibold">{latestMediaArtifact.title}</div>
                    <div
                      className="flex flex-wrap gap-3 text-[11px] font-mono-num"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      {Object.entries(latestMediaArtifact.meta).map(([k, v]) => (
                        <span key={k}>
                          {k}: {v}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="flex flex-col items-center justify-center rounded-2xl py-14 text-center px-6"
                  style={{
                    backgroundColor: 'var(--bg-table-head)',
                    border: '1px dashed var(--border-strong)',
                  }}
                >
                  <div className="icon-orb flex h-11 w-11 items-center justify-center">
                    {category === 'image' ? (
                      <ImageIcon className="h-5 w-5" />
                    ) : (
                      <Film className="h-5 w-5" />
                    )}
                  </div>
                  <p className="mt-3.5 text-[14px] font-semibold">
                    输入画面描述，体验防爆门禁护航下的本地生成
                  </p>
                  <p className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    显存不足时右侧门禁立即拦截，并支持原地一键释放空闲模型
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS[category === 'video' ? 'video' : 'image'].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setPrompt(q)}
                    className="btn-tactile rounded-full px-3.5 py-1.5 text-[11.5px] cursor-pointer"
                  >
                    {q.slice(0, 26)}...
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Tactile Composer */}
        <div
          className="shrink-0 px-5 py-4 sm:px-8"
          style={{ borderTop: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-table-head)' }}
        >
          <div className="mx-auto max-w-2xl">
            {!guard.allowed && (
              <div
                className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--status-danger-soft)',
                  border: '1px solid rgba(220,38,38,0.2)',
                  color: 'var(--status-danger)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span className="truncate font-medium">
                    无法执行：{guard.blockers[0]?.title}
                  </span>
                </div>
                {guard.suggestions[0] && (
                  <button
                    type="button"
                    onClick={() => handleApplySuggestion(guard.suggestions[0])}
                    className="btn-primary shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    {guard.suggestions[0].label}
                  </button>
                )}
              </div>
            )}

            <div
              className="rounded-2xl p-2.5 transition-all"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: `1px solid ${!guard.allowed ? 'rgba(220,38,38,0.35)' : 'var(--border-strong)'}`,
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (guard.allowed) handleSubmit();
                  }
                }}
                placeholder={
                  category === 'text'
                    ? `给 ${activeModel.name} 发消息… (Enter 发送，Shift+Enter 换行)`
                    : category === 'image'
                      ? `描述你想用 ${activeModel.name} 生成的画面…`
                      : `描述你想用 ${activeModel.name} 生成的视频镜头…`
                }
                className="w-full resize-none bg-transparent px-2.5 py-1 text-[13.5px] outline-none placeholder:text-[var(--text-tertiary)]"
              />

              <div className="mt-1 flex items-center justify-between gap-2 px-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium"
                    style={{ backgroundColor: 'var(--bg-surface-2)' }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: activeModel.loaded
                          ? 'var(--status-safe-dot)'
                          : 'var(--text-tertiary)',
                      }}
                    />
                    {activeModel.name}
                  </span>
                  <span
                    className="font-mono-num"
                    style={{
                      color: !guard.allowed ? 'var(--status-danger)' : 'var(--text-tertiary)',
                    }}
                  >
                    预计 {guard.projectedVramGb.toFixed(1)}/{guard.vramSafeLimitGb.toFixed(1)}G
                  </span>
                </div>

                {runningTextTask && category === 'text' ? (
                  <button
                    type="button"
                    onClick={() => client.cancelTask(runningTextTask.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--status-danger-soft)',
                      color: 'var(--status-danger)',
                    }}
                  >
                    <Square className="h-3 w-3" /> 停止
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!guard.allowed || !prompt.trim()}
                    onClick={() => handleSubmit()}
                    className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-[10px] px-3.5 text-[12px] font-medium cursor-pointer"
                  >
                    {!guard.allowed ? (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>风险拦截</span>
                      </>
                    ) : guard.willQueue ? (
                      <>
                        <span>加入安全队列</span>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        <span>{category === 'text' ? '发送' : '开始生成'}</span>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Collapsible Sculpted Inspector */}
      {inspectorOpen && (
        <aside className="surface-card hidden md:flex w-[340px] shrink-0 flex-col overflow-y-auto p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4" style={{ color: 'var(--text-tertiary)' }} />
              <h3 className="text-[14px] font-semibold tracking-tight">事前防爆预检</h3>
            </div>
            <span
              className="font-mono-num rounded-md px-2 py-0.5 text-[10.5px] font-medium"
              style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
            >
              Pre-Flight
            </span>
          </div>

          <GuardVerdictCard guard={guard} onApplySuggestion={handleApplySuggestion} />

          <div className="surface-panel p-4 space-y-3">
            <div className="flex items-center justify-between text-[12px]">
              <span style={{ color: 'var(--text-secondary)' }}>显存预测（含本次）</span>
              <span
                className="font-mono-num font-semibold"
                style={{
                  color:
                    guard.projectedVramGb > guard.vramSafeLimitGb
                      ? 'var(--status-danger)'
                      : 'var(--text-primary)',
                }}
              >
                {guard.projectedVramGb.toFixed(1)} / {guard.vramTotalGb} GB
              </span>
            </div>
            <VramBar
              gpu={hardware.gpu}
              safeLimitGb={guard.vramSafeLimitGb}
              projectedAddGb={guard.estimatedVramGb}
            />
            <div
              className="pt-2.5 flex items-center justify-between text-[11.5px] font-mono-num"
              style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              <span>64G 内存预测</span>
              <span>
                {guard.projectedRamGb.toFixed(1)} / {guard.ramSafeLimitGb} GB
              </span>
            </div>
          </div>

          {/* Model Picker */}
          <div className="space-y-2">
            <div className="text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              执行模型
            </div>
            <div className="space-y-1.5">
              {categoryModels.map((m) => {
                const selected = m.id === activeModel.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedWorkbenchModelId(m.id)}
                    className="w-full rounded-xl p-3 text-left transition-all cursor-pointer"
                    style={{
                      backgroundColor: selected ? 'var(--bg-surface-2)' : 'transparent',
                      border: `1px solid ${selected ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold">{m.name}</span>
                      {m.loaded && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                          style={{
                            backgroundColor: 'var(--status-safe-soft)',
                            color: 'var(--status-safe)',
                          }}
                        >
                          已驻留
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-1 flex items-center justify-between text-[11px] font-mono-num"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      <span>{m.quantization}</span>
                      <span>
                        ~{m.vramBaseGb}G 显存 · ~{m.ramBaseGb}G 内存
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Task Parameters */}
          <div className="surface-panel p-4 space-y-3.5">
            <div className="text-[12px] font-semibold">任务参数（实时联动显存）</div>

            {category === 'text' && (
              <div className="space-y-2">
                <div className="flex justify-between text-[12px]">
                  <span style={{ color: 'var(--text-secondary)' }}>上下文长度</span>
                  <span className="font-mono-num font-semibold">{contextLength / 1024}K</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[8192, 16384, 32768].map((ctx) => (
                    <button
                      key={ctx}
                      type="button"
                      onClick={() => setContextLength(ctx)}
                      className={`rounded-lg py-1.5 text-[11.5px] font-mono-num font-medium cursor-pointer ${
                        contextLength === ctx ? 'btn-primary' : 'btn-tactile'
                      }`}
                    >
                      {ctx / 1024}K
                    </button>
                  ))}
                </div>
              </div>
            )}

            {category === 'image' && (
              <>
                <div className="space-y-2">
                  <div className="flex justify-between text-[12px]">
                    <span style={{ color: 'var(--text-secondary)' }}>分辨率</span>
                    <span className="font-mono-num font-semibold">{resolution}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {['1024x1024', '1280x1280', '1536x1536'].map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => setResolution(res)}
                        className={`rounded-lg py-1.5 text-[11.5px] font-mono-num font-medium cursor-pointer ${
                          resolution === res ? 'btn-primary' : 'btn-tactile'
                        }`}
                      >
                        {res.split('x')[0]}p
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[12px]">
                    <span style={{ color: 'var(--text-secondary)' }}>采样步数</span>
                    <span className="font-mono-num font-semibold">{steps} 步</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={28}
                    value={steps}
                    onChange={(e) => setSteps(Number(e.target.value))}
                    className="w-full accent-[var(--text-primary)]"
                  />
                </div>
              </>
            )}

            {category === 'video' && (
              <div className="space-y-2">
                <div className="flex justify-between text-[12px]">
                  <span style={{ color: 'var(--text-secondary)' }}>视频时长（540p）</span>
                  <span className="font-mono-num font-semibold">{durationSec} 秒</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[3, 5, 8].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDurationSec(sec)}
                      className={`rounded-lg py-1.5 text-[11.5px] font-mono-num font-medium cursor-pointer ${
                        durationSec === sec ? 'btn-primary' : 'btn-tactile'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
