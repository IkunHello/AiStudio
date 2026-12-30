import {
  ArrowUp,
  Box,
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  Film,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  Orbit,
  PanelRightClose,
  PanelRightOpen,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GuardVerdictCard } from '../components/shared/GuardVerdictCard';
import { VramBar } from '../components/shared/VramBar';
import { GaussianSplatViewer } from '../components/viewers/GaussianSplatViewer';
import { GlbViewer } from '../components/viewers/GlbViewer';
import { HoldToTalkButton } from '../components/voice/HoldToTalkButton';
import { useStudio } from '../store/useStudioStore';
import type { ComputeRouteMode, GuardSuggestion, ModelCategory } from '../types/protocol';

const CATEGORY_TABS: { id: ModelCategory; label: string; icon: React.ElementType }[] = [
  { id: 'text', label: 'Agent 对话', icon: MessageSquare },
  { id: 'image', label: 'AI 生图', icon: ImageIcon },
  { id: 'video', label: 'AI 视频', icon: Film },
  { id: '3d', label: '3D (GLB)', icon: Box },
  { id: '3dgs', label: '3DGS 重建', icon: Orbit },
];

const QUICK_PROMPTS: Record<'text' | 'image' | 'video' | '3d' | '3dgs', string[]> = {
  text: [
    '对比一下今天用云端 DeepSeek 还是本地 Qwen3-14B 更划算，帮我规划一下显存分配',
    '帮我写一段一句话生成概念图并自动经 ComfyUI 转 Hunyuan3D GLB 的 Dify 工作流思路',
    '如何防止 Dify 直接调用本地 ComfyUI 绕过 4070 Ti 防爆门禁导致 OOM？',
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
  '3d': [
    '黑曜石与拉丝铝合金工业设计音频控制台，带旋钮与推子，PBR 贴图，适合导入 UE5',
    '极简主义流线雕塑桌灯，雪花石膏灯罩与哑光黑金属底座，建筑产品级白模',
  ],
  '3dgs': [
    '对上传的 118 帧极简中庭环拍视频执行 Brush 3DGS 重建，导出 .ksplat 预览与 UE5 .ply',
    '重建个人桌面工作站 3D 高斯场景，限制 120 帧控制在 4070 Ti 12G 安全显存内',
  ],
};

function triggerDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function renderInlineMarkdown(text: string): React.ReactNode {
  return text.split('\n').map((line, lineIdx) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <React.Fragment key={lineIdx}>
        {lineIdx > 0 && <br />}
        {tokens.map((tok, i) => {
          if (tok.startsWith('**') && tok.endsWith('**')) {
            return (
              <strong key={i} className="font-semibold">
                {tok.slice(2, -2)}
              </strong>
            );
          }
          if (tok.startsWith('`') && tok.endsWith('`')) {
            return (
              <code
                key={i}
                className="font-mono-num rounded px-1.5 py-0.5 text-[12px]"
                style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
              >
                {tok.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={i}>{tok}</React.Fragment>;
        })}
      </React.Fragment>
    );
  });
}

export const WorkbenchPage: React.FC = () => {
  const {
    state,
    theme,
    client,
    setPage,
    pushToast,
    selectedWorkbenchModelId,
    setSelectedWorkbenchModelId,
  } = useStudio();
  const { hardware, models, chatMessages, tasks, assets, policy, routing } = state;

  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedWorkbenchModelId) || models[0],
    [models, selectedWorkbenchModelId]
  );

  const [category, setCategory] = useState<ModelCategory>(
    selectedModel.category === 'audio' ? 'text' : selectedModel.category
  );
  const [prompt, setPrompt] = useState('');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  const [contextLength, setContextLength] = useState(8192);
  const [resolution, setResolution] = useState('1024x1024');
  const [steps, setSteps] = useState(8);
  const [durationSec, setDurationSec] = useState(5);
  const [octreeRes, setOctreeRes] = useState(256);
  const [splatFrames, setSplatFrames] = useState(120);
  const [videoFileName, setVideoFileName] = useState('iphone16_courtyard_scan.mov');
  const [uploadedVideoId, setUploadedVideoId] = useState<string | undefined>(undefined);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [refImageName, setRefImageName] = useState<string | undefined>(undefined);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refImageInputRef = useRef<HTMLInputElement | null>(null);

  const handleSpeak = async (msgId: string, text: string) => {
    setSpeakingMsgId(msgId);
    try {
      const audioUrl = await client.synthesizeSpeech(text);
      if (audioUrl) {
        const audio = new Audio(audioUrl);
        audio.onended = () => {
          URL.revokeObjectURL(audioUrl);
          setSpeakingMsgId(null);
        };
        audio.onerror = () => setSpeakingMsgId(null);
        await audio.play();
        return;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.replace(/[*`#]/g, ''));
        utter.lang = 'zh-CN';
        utter.onend = () => setSpeakingMsgId(null);
        utter.onerror = () => setSpeakingMsgId(null);
        window.speechSynthesis.speak(utter);
        return;
      }
      setSpeakingMsgId(null);
    } catch {
      setSpeakingMsgId(null);
    }
  };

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
    if (category === 'text' && chatMessages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, category]);

  const currentParams = useMemo(() => {
    if (category === 'text') return { contextLength };
    if (category === 'image') return { resolution, steps };
    if (category === 'video') return { durationSec, resolution: '960x540', comfyImageName: refImageName };
    if (category === '3d') return { octreeRes, steps: 24, comfyImageName: refImageName };
    return { splatFrames, videoFileName, uploadId: uploadedVideoId };
  }, [
    category,
    contextLength,
    resolution,
    steps,
    durationSec,
    octreeRes,
    splatFrames,
    videoFileName,
    uploadedVideoId,
    refImageName,
  ]);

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

  const latestAssetForCategory = useMemo(() => {
    const kind = category === '3d' ? 'glb' : category;
    return assets.find((a) => a.kind === kind);
  }, [assets, category]);

  const runningTextTask = useMemo(
    () => tasks.find((t) => t.category === 'text' && t.status === 'running'),
    [tasks]
  );

  const isCloudActive =
    activeModel.computeSource === 'cloud-api' || activeModel.computeSource === 'cloud-comfyui';

  const handleCategorySwitch = (next: ModelCategory) => {
    setCategory(next);
    const preferred =
      next === 'text' && routing.mode !== 'local-only'
        ? models.find((m) => m.id === 'deepseek-chat-cloud')
        : models.find((m) => m.category === next);
    if (preferred) setSelectedWorkbenchModelId(preferred.id);
  };

  const handleRouteSwitch = (mode: ComputeRouteMode) => {
    client.updateRouting({ mode });
    if (category === 'text') {
      const targetId = mode === 'local-only' ? 'qwen3-14b-q4' : 'deepseek-chat-cloud';
      setSelectedWorkbenchModelId(targetId);
    }
    pushToast({
      tone: 'info',
      title:
        mode === 'auto-hybrid'
          ? '已切至智能混合路由'
          : mode === 'cloud-first'
            ? '已切至云端优先（零本地显存）'
            : '已切至纯本地隐私模式（Ollama）',
    });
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
    } else if (s.action === 'fallback-cloud' && s.targetModelId) {
      const m = models.find((x) => x.id === s.targetModelId);
      setSelectedWorkbenchModelId(s.targetModelId);
      pushToast({
        tone: 'success',
        title: `已切换至云端兜底：${m?.name || '云端算力'}`,
        detail: '零本地显存占用，门禁已自动放行，可直接发送执行。',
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

  const handleSubmit = (overridePrompt?: string, voiceInput = false) => {
    const text = (overridePrompt ?? prompt).trim();
    if (!text) return;

    const res = client.submitTask({
      category,
      modelId: activeModel.id,
      prompt: text,
      voiceInput,
      params: currentParams,
    });

    if (!res.ok) {
      pushToast({
        tone: 'danger',
        title: '防爆门禁已拦截本次操作',
        detail: res.guard.blockers[0]?.title || '存在显存或温度风险，可点击右侧一键卸载或切云端兜底。',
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

  const handleExportUe5 = (assetId: string) => {
    const bundle = client.exportAssetForUe5(assetId);
    if (bundle) {
      triggerDownload(bundle.filename, bundle.content);
      pushToast({
        tone: 'success',
        title: '已导出 UE5 资产清单与导入配置',
        detail: `已下载 ${bundle.filename}（含坐标系转换与比例参数）。`,
      });
    }
  };

  const activeCategoryKey = (category === 'audio' ? 'text' : category) as keyof typeof QUICK_PROMPTS;

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1360px] gap-5 px-4 py-5 sm:px-7 overflow-hidden">
      {/* Left/Center: Floating White Editorial AI Canvas */}
      <div className="surface-card flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Sub-header with Single-Row Horizontally Scrollable Pill Tray */}
        <div
          className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-5 sm:py-3"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="pill-tray no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-0.5 overflow-x-auto sm:flex-initial">
            {CATEGORY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleCategorySwitch(tab.id)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap transition-all cursor-pointer sm:px-3"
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

          <div className="flex shrink-0 items-center gap-1.5">
            {category === 'text' && chatMessages.length > 0 && (
              <button
                type="button"
                onClick={() => client.clearChat()}
                className="btn-ghost inline-flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[12px] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">清空</span>
              </button>
            )}
            {/* Mobile Sheet Trigger */}
            <button
              type="button"
              onClick={() => setMobileInspectorOpen(true)}
              className="btn-tactile inline-flex md:hidden items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap cursor-pointer"
              style={
                !guard.allowed
                  ? {
                      backgroundColor: 'var(--status-danger-soft)',
                      color: 'var(--status-danger)',
                      borderColor: 'rgba(220,38,38,0.28)',
                    }
                  : undefined
              }
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>参数</span>
            </button>
            {/* Desktop Sidebar Toggle */}
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              className="btn-tactile hidden md:inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium whitespace-nowrap cursor-pointer"
              style={
                inspectorOpen
                  ? { borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }
                  : undefined
              }
            >
              {inspectorOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span>门禁与路由</span>
            </button>
          </div>
        </div>

        {/* Main Scrollable Canvas Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-8 sm:py-6">
          {category === 'text' ? (
            <div className="mx-auto max-w-2xl space-y-6">
              {chatMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-3 sm:py-10 text-center">
                  <div className="icon-orb flex h-12 w-12 items-center justify-center">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-[19px] font-semibold tracking-tight">
                    Kun AI Studio · 多模态 Agent 工作台
                  </h2>
                  <p className="mt-1.5 max-w-md text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                    Dify 编排 + LiteLLM 云端/本地混合路由 + SenseVoice CPU 语音输入，所有触碰本地显卡的调用统一经 FastAPI BFF 防爆门禁护航。
                  </p>
                  <div className="mt-6 grid w-full grid-cols-1 gap-2.5 text-left">
                    {QUICK_PROMPTS.text.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleSubmit(q)}
                        className="surface-panel px-4 py-3 text-[12.5px] transition-colors hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                        style={{ color: 'var(--text-primary)' }}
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
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed ${
                        msg.role === 'user' ? 'btn-primary' : 'surface-panel'
                      }`}
                    >
                      {msg.role === 'user' && msg.voiceInput && (
                        <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10.5px]">
                          <Mic className="h-2.5 w-2.5" />
                          <span>SenseVoice CPU 转写</span>
                        </div>
                      )}

                      {msg.role === 'assistant' && msg.workflowSteps && msg.workflowSteps.length > 0 && (
                        <div
                          className="mb-2.5 space-y-1 rounded-xl px-3 py-2 text-[11.5px]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {msg.workflowSteps.map((ws) => (
                            <div key={ws.id} className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 min-w-0 truncate">
                                <CheckCircle2
                                  className="h-3 w-3 shrink-0"
                                  style={{
                                    color:
                                      ws.status === 'done'
                                        ? 'var(--status-safe)'
                                        : 'var(--status-warn)',
                                  }}
                                />
                                <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                                  {ws.label}
                                </span>
                              </span>
                              <span
                                className="font-mono-num shrink-0 text-[10.5px]"
                                style={{ color: 'var(--text-tertiary)' }}
                              >
                                {ws.durationMs ? `${ws.durationMs}ms` : ws.engine}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="leading-relaxed">
                        {msg.content ? renderInlineMarkdown(msg.content) : '正在流式生成中…'}
                      </div>
                    </div>

                    {msg.role === 'assistant' && (
                      <div
                        className="mt-1.5 flex flex-wrap items-center gap-2 px-1 text-[11px] font-mono-num"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <span className="inline-flex items-center gap-1">
                          {msg.routeSource === 'cloud-api' ? (
                            <Cloud className="h-3 w-3" />
                          ) : (
                            <Cpu className="h-3 w-3" />
                          )}
                          <span>{msg.modelName}</span>
                        </span>
                        {msg.metrics && (
                          <>
                            <span>·</span>
                            <span>{msg.metrics.tokensPerSec} tok/s</span>
                            <span>·</span>
                            <span>TTFT {msg.metrics.ttftMs}ms</span>
                            <span>·</span>
                            <span>
                              {msg.metrics.vramUsedGb === 0
                                ? `0G 显存 · ¥${(msg.metrics.costCny ?? 0.003).toFixed(3)}`
                                : `${msg.metrics.vramUsedGb}G 显存`}
                            </span>
                          </>
                        )}
                        {!msg.streaming && msg.content && (
                          <button
                            type="button"
                            onClick={() => void handleSpeak(msg.id, msg.content)}
                            title="Edge-TTS 语音朗读回复"
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[var(--bg-surface-2)] cursor-pointer"
                            style={{ color: speakingMsgId === msg.id ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                          >
                            <Volume2 className="h-3 w-3" />
                            <span>{speakingMsgId === msg.id ? '朗读中' : '朗读'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {/* Active Task Progress Bar */}
              {activeMediaTask && (
                <div className="surface-panel p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 animate-pulse rounded-full"
                        style={{ backgroundColor: 'var(--status-safe-dot)' }}
                      />
                      <span className="text-[14px] font-semibold">{activeMediaTask.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => client.cancelTask(activeMediaTask.id)}
                      className="rounded-lg px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--status-danger-soft)',
                        color: 'var(--status-danger)',
                      }}
                    >
                      中止任务
                    </button>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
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

              {/* Reference Image Upload for Hunyuan3D / Wan I2V */}
              {(category === '3d' || category === 'video') && (
                <div
                  className="surface-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  style={{ borderStyle: 'dashed', borderColor: 'var(--border-strong)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="icon-orb flex h-9 w-9 shrink-0 items-center justify-center">
                      <ImageIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">
                        {refImageName
                          ? `已绑定参考图：${refImageName}`
                          : category === '3d'
                            ? '可选：上传单张产品/概念参考图（Hunyuan3D 图生 GLB）'
                            : '可选：上传首帧参考图（Wan 2.2 I2V 图生视频）'}
                      </div>
                      <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                        上传后自动同步至本机 ComfyUI /upload/image 供工作流直接调用
                      </div>
                    </div>
                  </div>
                  <input
                    ref={refImageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setUploadingImage(true);
                      try {
                        const res = await client.uploadReferenceImage(f);
                        setRefImageName(res.comfyName);
                        pushToast({
                          tone: 'success',
                          title: `参考图已上传：${res.filename}`,
                          detail: `已同步 ComfyUI 名称 ${res.comfyName} (${res.sizeMb} MB)。`,
                        });
                      } catch (err) {
                        pushToast({ tone: 'danger', title: '参考图上传失败', detail: String(err) });
                      } finally {
                        setUploadingImage(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => refImageInputRef.current?.click()}
                    className="btn-tactile shrink-0 rounded-[10px] px-3.5 py-2 text-[12px] font-medium cursor-pointer"
                  >
                    {uploadingImage ? '上传中...' : refImageName ? '更换参考图' : '上传参考图'}
                  </button>
                </div>
              )}

              {/* 3DGS Video Upload Dropzone */}
              {category === '3dgs' && (
                <div
                  className="surface-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  style={{ borderStyle: 'dashed', borderColor: 'var(--border-strong)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="icon-orb flex h-9 w-9 shrink-0 items-center justify-center">
                      <Upload className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">
                        已选实拍素材：{videoFileName}
                      </div>
                      <div className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                        流水线：ffmpeg 抽帧 ({splatFrames} 帧) → COLMAP/glomap → Brush WGPU → .ksplat + UE5 .ply
                      </div>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setUploadingVideo(true);
                      try {
                        const res = await client.uploadVideoFile(f);
                        setVideoFileName(res.filename);
                        setUploadedVideoId(res.uploadId);
                        pushToast({
                          tone: 'success',
                          title: `视频已上传至主机：${res.filename}`,
                          detail: `体积 ${res.sizeMb} MB · 已绑定至本次 Brush 3DGS 流水线。`,
                        });
                      } catch (err) {
                        pushToast({
                          tone: 'danger',
                          title: '视频上传失败',
                          detail: String(err),
                        });
                      } finally {
                        setUploadingVideo(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingVideo}
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-tactile shrink-0 rounded-[10px] px-3.5 py-2 text-[12px] font-medium cursor-pointer"
                  >
                    {uploadingVideo ? '上传中...' : uploadedVideoId ? '已上传 · 更换视频' : '选择手机视频'}
                  </button>
                </div>
              )}

              {/* Interactive Live Preview Canvas for 3D / 3DGS / Image / Video */}
              {category === '3d' ? (
                <div className="space-y-3">
                  <GlbViewer
                    url={latestAssetForCategory?.previewUrl}
                    preset={latestAssetForCategory?.proceduralPreset || 'audio-console'}
                    theme={theme}
                    polyCount={latestAssetForCategory?.metrics.polyCount || 42680}
                    className="h-[340px]"
                  />
                  {latestAssetForCategory && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12px]">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        当前预览：<strong style={{ color: 'var(--text-primary)' }}>{latestAssetForCategory.title}</strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportUe5(latestAssetForCategory.id)}
                          className="btn-tactile inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          一键导出 UE5
                        </button>
                        <button
                          type="button"
                          onClick={() => setPage('tasks')}
                          className="btn-ghost rounded-[9px] px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                        >
                          在资产库查看全部 →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : category === '3dgs' ? (
                <div className="space-y-3">
                  <GaussianSplatViewer
                    url={latestAssetForCategory?.previewUrl}
                    preset={latestAssetForCategory?.proceduralPreset || 'courtyard-splat'}
                    splatCount={latestAssetForCategory?.metrics.splatCount || 284500}
                    fileSizeMb={latestAssetForCategory?.metrics.fileSizeMb || 16.8}
                    className="h-[340px]"
                  />
                  {latestAssetForCategory && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12px]">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        当前高斯场：<strong style={{ color: 'var(--text-primary)' }}>{latestAssetForCategory.title}</strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportUe5(latestAssetForCategory.id)}
                          className="btn-tactile inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          导出 UE5 (.ply 包)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPage('tasks')}
                          className="btn-ghost rounded-[9px] px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                        >
                          进入资产库 →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : latestAssetForCategory?.thumbnailUrl ? (
                <div className="overflow-hidden rounded-2xl" style={{ border: '1px solid var(--border-subtle)' }}>
                  <img
                    src={latestAssetForCategory.thumbnailUrl}
                    alt={latestAssetForCategory.title}
                    className="max-h-[320px] w-full object-cover"
                  />
                </div>
              ) : (
                <div className="surface-panel flex flex-col items-center justify-center px-6 py-10 text-center">
                  <div className="icon-orb flex h-11 w-11 items-center justify-center">
                    {category === 'video' ? (
                      <Film className="h-5 w-5" />
                    ) : (
                      <ImageIcon className="h-5 w-5" />
                    )}
                  </div>
                  <div className="mt-3.5 text-[14.5px] font-semibold">
                    {category === 'video'
                      ? `${activeModel.name} · 视频创作画布`
                      : `${activeModel.name} · 概念生图画布`}
                  </div>
                  <p className="mt-1 max-w-md text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    输入描述词或点击下方快捷灵感即可提交至 ComfyUI 串行队列，成品自动归档资产库并释放显存。
                  </p>
                </div>
              )}

              {/* Quick Prompts */}
              <div className="space-y-2 pb-2">
                <div className="text-[11.5px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
                  快捷灵感提示词（点击一键填充）
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {QUICK_PROMPTS[activeCategoryKey].map((q, idx, arr) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setPrompt(q)}
                      className={`surface-panel px-3.5 py-2.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-surface-hover)] cursor-pointer ${
                        arr.length % 2 === 1 && idx === arr.length - 1 ? 'sm:col-span-2' : ''
                      }`}
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Floating Prompt Composer with Mobile Inline Guard Bar & Voice */}
        <div
          className="shrink-0 px-3 pb-3 pt-2 sm:px-6 sm:pb-5"
          style={{ borderTop: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="mx-auto max-w-3xl space-y-2">
            {/* Mobile Inline Guard Recovery Bar when Blocked */}
            {!guard.allowed && (
              <div
                className="flex md:hidden items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11.5px]"
                style={{
                  backgroundColor: 'var(--status-danger-soft)',
                  border: '1px solid rgba(220,38,38,0.22)',
                  color: 'var(--status-danger)',
                }}
              >
                <span className="truncate font-medium">
                  {guard.blockers[0]?.title || '防爆门禁已拦截'}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {guard.suggestions[0] && (
                    <button
                      type="button"
                      onClick={() => handleApplySuggestion(guard.suggestions[0])}
                      className="btn-primary rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                    >
                      {guard.suggestions[0].action === 'fallback-cloud' ? '切云端兜底' : '一键解围'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMobileInspectorOpen(true)}
                    className="btn-tactile rounded-lg px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                  >
                    详情
                  </button>
                </div>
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
                    ? `向 ${activeModel.name} 提问或点击语音键说话… (Enter 发送)`
                    : category === 'image'
                      ? `描述你想用 ${activeModel.name} 生成的画面…`
                      : category === '3d'
                        ? `描述你想用 ${activeModel.name} 生成的 3D 模型（直出 GLB 可导 UE5）…`
                        : category === '3dgs'
                          ? `输入本次 3DGS 重建备注或直接点击开始训练 ${videoFileName}…`
                          : `描述你想用 ${activeModel.name} 生成的视频镜头…`
                }
                className="w-full resize-none bg-transparent px-2 py-1 text-[13.5px] outline-none placeholder:text-[var(--text-tertiary)]"
              />

              <div className="mt-1 flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen(true)}
                  className="flex min-w-0 items-center gap-2 text-[11.5px] text-left cursor-pointer md:cursor-default"
                >
                  <span
                    className="inline-flex max-w-[160px] sm:max-w-none items-center gap-1.5 rounded-lg px-2 py-1 font-medium truncate"
                    style={{ backgroundColor: 'var(--bg-surface-2)' }}
                  >
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: isCloudActive
                          ? 'var(--status-safe-dot)'
                          : activeModel.loaded
                            ? 'var(--status-safe-dot)'
                            : 'var(--text-tertiary)',
                      }}
                    />
                    <span className="truncate">{activeModel.name}</span>
                  </span>
                  <span
                    className="hidden sm:inline font-mono-num whitespace-nowrap"
                    style={{
                      color: !guard.allowed ? 'var(--status-danger)' : 'var(--text-tertiary)',
                    }}
                  >
                    {isCloudActive
                      ? 'Cloud · 0G 本地显存'
                      : `预计 ${guard.projectedVramGb.toFixed(1)}/${guard.vramSafeLimitGb.toFixed(1)}G`}
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-1.5">
                  {category === 'text' && (
                    <HoldToTalkButton
                      disabled={!guard.allowed}
                      transcribeFn={(blob, fb) => client.transcribeVoiceBlob(blob, fb)}
                      onTranscribed={(text) => {
                        pushToast({
                          tone: 'success',
                          title: 'SenseVoice CPU 转写完成',
                          detail: '已自动发送至 Agent 工作流。',
                        });
                        handleSubmit(text, true);
                      }}
                    />
                  )}

                  {runningTextTask && category === 'text' ? (
                    <button
                      type="button"
                      onClick={() => client.cancelTask(runningTextTask.id)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-medium whitespace-nowrap cursor-pointer"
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
                      disabled={!guard.allowed || (!prompt.trim() && category !== '3dgs')}
                      onClick={() =>
                        handleSubmit(
                          prompt.trim() ||
                            (category === '3dgs' ? `Brush 3DGS 重建：${videoFileName} (${splatFrames}帧)` : '')
                        )
                      }
                      className="btn-primary inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-[12px] font-medium whitespace-nowrap cursor-pointer"
                    >
                      {!guard.allowed ? (
                        <>
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>风险拦截</span>
                        </>
                      ) : guard.willQueue ? (
                        <>
                          <span>加入队列</span>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          <span>
                            {category === 'text'
                              ? '发送'
                              : category === '3dgs'
                                ? '启动重建'
                                : '开始生成'}
                          </span>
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
      </div>

      {/* Reusable Inspector Panel Content (Desktop Right Sidebar + Mobile Bottom Sheet) */}
      {(() => {
        const inspectorContent = (
          <div className="space-y-4">
            {/* Hybrid Compute Route Switch */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  算力路由策略
                </span>
                <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  今日 ¥{routing.todayCloudCostCny.toFixed(2)}
                </span>
              </div>
              <div className="pill-tray grid grid-cols-3 gap-0.5">
                {(
                  [
                    { id: 'auto-hybrid', label: '智能混合' },
                    { id: 'cloud-first', label: '云端优先' },
                    { id: 'local-only', label: '纯本地' },
                  ] as const
                ).map((r) => {
                  const active = routing.mode === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => handleRouteSwitch(r.id)}
                      className="rounded-[9px] py-1.5 text-[11.5px] font-medium transition-all cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        boxShadow: active ? 'var(--shadow-card)' : 'none',
                      }}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4" style={{ color: 'var(--text-tertiary)' }} />
                <h3 className="text-[14px] font-semibold tracking-tight">事前防爆预检</h3>
              </div>
              <span
                className="font-mono-num rounded-md px-2 py-0.5 text-[10.5px] font-medium"
                style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)' }}
              >
                {isCloudActive ? 'Cloud Bypass' : 'Pre-Flight'}
              </span>
            </div>

            <GuardVerdictCard
              guard={guard}
              onApplySuggestion={(s) => {
                handleApplySuggestion(s);
                setMobileInspectorOpen(false);
              }}
            />

            <div className="surface-panel p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>GPU 显存预测</span>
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
                className="pt-2 flex items-center justify-between text-[11.5px] font-mono-num"
                style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <span>{Math.round(hardware.memory.totalGb)}G 内存预测</span>
                <span>
                  {guard.projectedRamGb.toFixed(1)} / {guard.ramSafeLimitGb} GB
                </span>
              </div>
            </div>

            {/* Compact Scrollable Model Picker so Parameters stay visible above the fold */}
            <div className="space-y-2">
              <div className="text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                执行引擎 / 模型
              </div>
              <div className="max-h-[210px] space-y-1.5 overflow-y-auto pr-0.5">
                {categoryModels.map((m) => {
                  const selected = m.id === activeModel.id;
                  const cloud =
                    m.computeSource === 'cloud-api' || m.computeSource === 'cloud-comfyui';
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedWorkbenchModelId(m.id)}
                      className="w-full rounded-xl p-2.5 text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--bg-surface-2)' : 'transparent',
                        border: `1px solid ${selected ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[12.5px] font-semibold">{m.name}</span>
                        {cloud ? (
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: 'var(--accent-blue-soft)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            Cloud · 0G
                          </span>
                        ) : (
                          m.loaded && (
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                              style={{
                                backgroundColor: 'var(--status-safe-soft)',
                                color: 'var(--status-safe)',
                              }}
                            >
                              已驻留
                            </span>
                          )
                        )}
                      </div>
                      <div
                        className="mt-1 flex items-center justify-between gap-2 text-[11px] font-mono-num"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <span className="truncate">{m.quantization}</span>
                        <span className="shrink-0 whitespace-nowrap">
                          {cloud
                            ? m.costHint || '按量 API'
                            : `~${m.vramBaseGb}G 显 · ~${m.ramBaseGb}G 内`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Task Parameters */}
            <div className="surface-panel p-3.5 space-y-3">
              <div className="text-[12px] font-semibold">任务参数（实时联动门禁）</div>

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

              {category === '3d' && (
                <div className="space-y-2">
                  <div className="flex justify-between text-[12px]">
                    <span style={{ color: 'var(--text-secondary)' }}>Octree 网格精度</span>
                    <span className="font-mono-num font-semibold">{octreeRes}³</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[192, 256, 384].map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => setOctreeRes(res)}
                        className={`rounded-lg py-1.5 text-[11.5px] font-mono-num font-medium cursor-pointer ${
                          octreeRes === res ? 'btn-primary' : 'btn-tactile'
                        }`}
                      >
                        {res}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {category === '3dgs' && (
                <div className="space-y-2">
                  <div className="flex justify-between text-[12px]">
                    <span style={{ color: 'var(--text-secondary)' }}>COLMAP 抽帧上限</span>
                    <span className="font-mono-num font-semibold">{splatFrames} 帧</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[80, 120, 160].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setSplatFrames(cnt)}
                        className={`rounded-lg py-1.5 text-[11.5px] font-mono-num font-medium cursor-pointer ${
                          splatFrames === cnt ? 'btn-primary' : 'btn-tactile'
                        }`}
                      >
                        {cnt} 帧
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );

        return (
          <>
            {inspectorOpen && (
              <aside className="surface-card hidden md:flex w-[348px] shrink-0 flex-col overflow-y-auto p-5">
                {inspectorContent}
              </aside>
            )}

            {mobileInspectorOpen && (
              <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40 backdrop-blur-[2px] md:hidden">
                <div className="flex-1" onClick={() => setMobileInspectorOpen(false)} />
                <div
                  className="max-h-[82vh] overflow-y-auto rounded-t-3xl p-5 pb-8"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderTop: '1px solid var(--border-subtle)',
                    boxShadow: 'var(--shadow-float)',
                  }}
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className="text-[15px] font-semibold">门禁预检、模型与路由</div>
                    <button
                      type="button"
                      onClick={() => setMobileInspectorOpen(false)}
                      className="btn-tactile flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {inspectorContent}
                </div>
              </div>
            )}
          </>
        );
      })()}
    </div>
  );
};
