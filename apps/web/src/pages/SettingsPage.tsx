import {
  Check,
  Cloud,
  Copy,
  KeyRound,
  Plus,
  Server,
  Terminal,
  Trash2,
  Wifi,
} from 'lucide-react';
import React, { useState } from 'react';
import { BACKEND_API_CONTRACTS } from '../services/liveServer';
import { useStudio } from '../store/useStudioStore';

export const SettingsPage: React.FC = () => {
  const {
    state,
    client,
    pushToast,
    activeClientMode,
    switchClientMode,
    authToken,
    setAuthToken,
    sessionRole,
  } = useStudio();
  const { connection } = state;

  const [newKeyName, setNewKeyName] = useState('');
  const [newDemoLabel, setNewDemoLabel] = useState('作品集面试官演示链接');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
    pushToast({ tone: 'info', title: '已复制到剪贴板' });
  };

  const openaiSnippet = `from openai import OpenAI

client = OpenAI(
    base_url="${connection.lanEndpoint}/v1",
    api_key="sk-kun-your-api-key"
)

# 所有推理自动通过主机 RTX 4070 Ti 显存与温度防爆门禁
resp = client.chat.completions.create(
    model="cloud-default",  # 或 local-qwen3-14b
    messages=[{"role": "user", "content": "帮我检查这段代码的性能瓶颈"}],
    stream=True
)`;

  return (
    <div className="mx-auto max-w-[1220px] px-5 py-9 sm:px-8 sm:py-12 space-y-8">
      <div>
        <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.03em]">
          主机连接、网关与演示中心
        </h1>
        <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          管理 FastAPI BFF 接入（Tailscale HTTPS / Cloudflare Tunnel）、Dify/LiteLLM 底座及面试官只读演示 Token
        </p>
      </div>

      {/* Host Connection Modes */}
      <div className="surface-card p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="icon-orb flex h-9 w-9 items-center justify-center">
              <Cloud className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15.5px] font-semibold">算力主机接入模式</h2>
              <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                一键在「仿真演示」与「真机 FastAPI BFF」之间无缝热切换
              </p>
            </div>
          </div>
          <span
            className="rounded-full px-3 py-1 text-[11.5px] font-mono-num font-medium"
            style={{
              backgroundColor:
                activeClientMode === 'live' ? 'var(--status-safe-soft)' : 'var(--bg-surface-2)',
              color: activeClientMode === 'live' ? 'var(--status-safe)' : 'var(--text-secondary)',
            }}
          >
            {activeClientMode === 'live' ? 'LiveServerClient 已激活' : 'MockServerClient 仿真中'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            {
              id: 'simulation' as const,
              title: '仿真演示模式（内置）',
              desc: '内置 4070 Ti + 64G 仿真与 3D/3DGS 资产库，零后端即可验收全流程。',
              icon: Terminal,
            },
            {
              id: 'lan' as const,
              title: 'Tailscale HTTPS / 局域网直连',
              desc: '直连家里 Windows 原生 FastAPI BFF，支持手机 PWA 录音与全权限控制。',
              icon: Wifi,
            },
            {
              id: 'cloud-relay' as const,
              title: 'Cloudflare Tunnel 外网演示',
              desc: '通过 CF Tunnel 暴露受限 BFF，支持面试官安全体验与配额控制。',
              icon: Server,
            },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = connection.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  client.updateConnection({ mode: opt.id });
                  if (opt.id === 'simulation') {
                    switchClientMode('simulation');
                  } else {
                    const target =
                      opt.id === 'lan' ? connection.lanEndpoint : connection.cloudflareTunnelUrl;
                    switchClientMode('live', target);
                  }
                  pushToast({
                    tone: 'info',
                    title: `已切换接入：${opt.title}`,
                    detail:
                      opt.id === 'simulation'
                        ? '继续使用内置 1s 实时硬件仿真数据。'
                        : '已切换至 LiveServerClient 尝试连接 FastAPI BFF (/ws/live)。',
                  });
                }}
                className="rounded-2xl p-4 text-left transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                  border: `1.5px solid ${active ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
                }}
              >
                <Icon
                  className="h-4 w-4"
                  style={{ color: active ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                />
                <div className="mt-3 text-[13.5px] font-semibold">{opt.title}</div>
                <div
                  className="mt-1 text-[11.5px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
          <div>
            <label className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              FastAPI BFF / Tailscale HTTPS 地址
            </label>
            <input
              type="text"
              value={connection.lanEndpoint}
              onChange={(e) => client.updateConnection({ lanEndpoint: e.target.value })}
              className="mt-1.5 w-full rounded-xl px-3.5 py-2 font-mono-num text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
          </div>
          <div>
            <label className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Cloudflare Tunnel 公网演示域名（HTTPS）
            </label>
            <input
              type="text"
              value={connection.cloudflareTunnelUrl}
              onChange={(e) => client.updateConnection({ cloudflareTunnelUrl: e.target.value })}
              className="mt-1.5 w-full rounded-xl px-3.5 py-2 font-mono-num text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
          </div>
          <div>
            <label className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Dify Workflow 内部地址（仅 127.0.0.1）
            </label>
            <input
              type="text"
              value={connection.difyEndpoint}
              onChange={(e) => client.updateConnection({ difyEndpoint: e.target.value })}
              className="mt-1.5 w-full rounded-xl px-3.5 py-2 font-mono-num text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
          </div>
          <div>
            <label className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              LiteLLM Proxy 网关地址（仅 127.0.0.1）
            </label>
            <input
              type="text"
              value={connection.litellmEndpoint}
              onChange={(e) => client.updateConnection({ litellmEndpoint: e.target.value })}
              className="mt-1.5 w-full rounded-xl px-3.5 py-2 font-mono-num text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
          </div>
          <div className="md:col-span-2">
            <div className="flex items-center justify-between">
              <label className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                远程鉴权 Token（Tailscale / Cloudflare Tunnel 外网访问需填 KUN_OWNER_TOKEN）
              </label>
              <span
                className="font-mono-num rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                style={{
                  backgroundColor:
                    sessionRole === 'owner'
                      ? 'var(--status-safe-soft)'
                      : sessionRole === 'demo'
                        ? 'var(--status-warn-soft)'
                        : 'var(--status-danger-soft)',
                  color:
                    sessionRole === 'owner'
                      ? 'var(--status-safe)'
                      : sessionRole === 'demo'
                        ? 'var(--status-warn)'
                        : 'var(--status-danger)',
                }}
              >
                当前身份：{sessionRole === 'owner' ? 'Owner 全权限' : sessionRole === 'demo' ? 'Demo 访客只读' : '未鉴权'}
              </span>
            </div>
            <input
              type="password"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder="输入 apps/server/.env 中的 KUN_OWNER_TOKEN（本机 127.0.0.1 可留空）"
              className="mt-1.5 w-full rounded-xl px-3.5 py-2 font-mono-num text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Portfolio Demo Token Generator (Public Interview Safety) */}
      <div className="surface-card p-6 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[15.5px] font-semibold">面试官只读演示链接（Portfolio Demo Token）</h2>
            <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
              通过 Cloudflare Tunnel 演示时，仅允许访客查看实时大屏、交互预览 3D/3DGS 资产与限额对话，禁止刷爆账单或占满显卡
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newDemoLabel}
              onChange={(e) => setNewDemoLabel(e.target.value)}
              className="rounded-[10px] px-3 py-1.5 text-[12px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
            <button
              type="button"
              onClick={() => {
                const rec = client.createDemoToken(newDemoLabel, 20);
                handleCopy(rec.id, rec.url);
                pushToast({
                  tone: 'success',
                  title: '已签发并复制面试演示链接',
                  detail: `有效期至 ${rec.expiresAt}，限额 ${rec.maxQuota} 次对话。`,
                });
              }}
              className="btn-primary inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-1.5 text-[12px] font-medium cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              生成演示链接
            </button>
          </div>
        </div>

        <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {connection.demoTokens.map((d) => (
            <div
              key={d.id}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">{d.label}</div>
                <div className="font-mono-num truncate text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  {d.url} · 剩余 {d.remainingQuota}/{d.maxQuota} 次 · 截止 {d.expiresAt}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(d.id, d.url)}
                  className="btn-tactile inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] cursor-pointer"
                >
                  {copiedId === d.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  复制
                </button>
                <button
                  type="button"
                  onClick={() => client.revokeDemoToken(d.id)}
                  className="btn-ghost rounded-lg p-1.5 cursor-pointer"
                  title="吊销演示链接"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* API Keys + OpenAI Snippet */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="surface-card p-6 lg:col-span-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="icon-orb flex h-8 w-8 items-center justify-center">
              <KeyRound className="h-3.5 w-3.5" />
            </div>
            <h2 className="text-[15px] font-semibold">外部客户端 API Keys</h2>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="输入用途名称，如：iPad 客户端 / Cursor"
              className="flex-1 rounded-[10px] px-3.5 py-2 text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
            <button
              type="button"
              onClick={() => {
                client.createApiKey(newKeyName, 'inference-only');
                setNewKeyName('');
                pushToast({ tone: 'success', title: '已签发新 API Key' });
              }}
              className="btn-primary inline-flex items-center gap-1 rounded-[10px] px-3.5 py-2 text-[12px] font-medium cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> 创建
            </button>
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {connection.apiKeys.map((k) => (
              <div
                key={k.id}
                className="flex items-center justify-between gap-2 py-3 text-[12.5px]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{k.name}</div>
                  <div className="font-mono-num text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                    {k.prefix} · 最近使用 {k.lastUsed}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    client.revokeApiKey(k.id);
                    pushToast({ tone: 'warn', title: `已吊销密钥：${k.name}` });
                  }}
                  className="btn-ghost rounded-lg p-1.5 cursor-pointer"
                  title="吊销密钥"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-card p-6 lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold">OpenAI 兼容接口快速接入</h2>
            <button
              type="button"
              onClick={() => handleCopy('snippet', openaiSnippet)}
              className="btn-tactile inline-flex items-center gap-1 rounded-[9px] px-2.5 py-1 text-[11.5px] font-medium cursor-pointer"
            >
              {copiedId === 'snippet' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              复制代码
            </button>
          </div>
          <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            所有外部 SDK / Open WebUI / IDE 请求进入主机均受同一套显存防爆门禁保护
          </p>
          <pre
            className="overflow-x-auto rounded-xl p-4 font-mono-num text-[11.5px] leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <code>{openaiSnippet}</code>
          </pre>
        </div>
      </div>

      {/* Hairline Backend Contract Table */}
      <div className="surface-card overflow-hidden">
        <div className="px-6 py-5">
          <h2 className="text-[15.5px] font-semibold">预留后端对接契约清单（Phase 2 零改 UI 直连）</h2>
          <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            前端已通过 IAiServerClient 抽象，Phase 2 Windows FastAPI 服务按此契约实现即可接管真机
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead>
              <tr
                className="text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-table-head)',
                  color: 'var(--text-tertiary)',
                  borderTop: '1px solid var(--border-subtle)',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <th className="py-3 pl-6 pr-3 font-medium">协议</th>
                <th className="py-3 px-3 font-medium">接口路径</th>
                <th className="py-3 px-3 font-medium">职责说明</th>
                <th className="py-3 pl-3 pr-6 font-medium text-right">契约状态</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {BACKEND_API_CONTRACTS.map((c) => (
                <tr
                  key={c.path}
                  className="transition-colors hover:bg-[var(--bg-table-hover)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <td className="py-3 pl-6 pr-3 font-mono-num font-semibold">{c.method}</td>
                  <td className="py-3 px-3 font-mono-num">{c.path}</td>
                  <td className="py-3 px-3" style={{ color: 'var(--text-secondary)' }}>
                    {c.purpose}
                  </td>
                  <td className="py-3 pl-3 pr-6 text-right">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--status-safe-soft)',
                        color: 'var(--status-safe)',
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--status-safe-dot)' }}
                      />
                      已就绪
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
