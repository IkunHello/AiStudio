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
  const { state, client, pushToast } = useStudio();
  const { connection } = state;

  const [newKeyName, setNewKeyName] = useState('');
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

# 请求将自动通过主机 RTX 4070 Ti 显存与温度防爆门禁
resp = client.chat.completions.create(
    model="qwen3-14b-q4",
    messages=[{"role": "user", "content": "帮我检查这段代码的性能瓶颈"}],
    stream=True
)`;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
      <div>
        <div className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          Web 云端平台 ↔ Windows 主机接入与标准接口契约
        </div>
        <h1 className="mt-1 text-[24px] font-semibold tracking-tight">主机连接与 API 接口中心</h1>
      </div>

      {/* Connection Mode Card */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Cloud className="h-4 w-4" style={{ color: 'var(--accent-blue)' }} />
          <h2 className="text-[15px] font-semibold">算力主机接入模式</h2>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            {
              id: 'simulation' as const,
              title: 'Phase 1 · 仿真演示模式（当前）',
              desc: '内置高保真 4070 Ti + 64G 仿真引擎，零后端即可体验全功能与防爆门禁。',
              icon: Terminal,
            },
            {
              id: 'lan' as const,
              title: 'Phase 2 · 局域网 / VPN 直连',
              desc: '直连家里 Windows 主机 FastAPI 服务，适合家庭局域网与 Tailscale/WireGuard。',
              icon: Wifi,
            },
            {
              id: 'cloud-relay' as const,
              title: 'Phase 2 · 云端反向中继模式',
              desc: 'Web 端部署云服务器，Windows 主机主动加密建连（无需公网 IP）。',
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
                  pushToast({
                    tone: 'info',
                    title: `已切换接入视图：${opt.title}`,
                    detail:
                      opt.id === 'simulation'
                        ? '继续使用内置实时硬件仿真数据。'
                        : 'Phase 2 Windows 后端启动后即可按此端点直连，当前保持界面在线演示。',
                  });
                }}
                className="rounded-xl p-4 text-left transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                  border: `1.5px solid ${active ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
                }}
              >
                <Icon className="h-4 w-4" style={{ color: active ? 'var(--text-primary)' : 'var(--text-tertiary)' }} />
                <div className="mt-2.5 text-[13px] font-semibold">{opt.title}</div>
                <div className="mt-1 text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
          <div>
            <label className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              局域网主机服务地址（LAN Endpoint）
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
              云端中继加密隧道（Cloud Relay WSS）
            </label>
            <input
              type="text"
              value={connection.cloudRelayUrl}
              onChange={(e) => client.updateConnection({ cloudRelayUrl: e.target.value })}
              className="mt-1.5 w-full rounded-xl px-3.5 py-2 font-mono-num text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-subtle)',
              }}
            />
          </div>
        </div>
      </div>

      {/* API Keys & OpenAI Snippet */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="surface-card p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4" style={{ color: 'var(--accent-blue)' }} />
            <h2 className="text-[15px] font-semibold">外部客户端 API Keys</h2>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="输入用途名称，如：iPad 客户端 / Cursor"
              className="flex-1 rounded-xl px-3.5 py-2 text-[12.5px] outline-none"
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
              className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-medium cursor-pointer"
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
                  <div className="font-medium truncate">{k.name}</div>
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

        <div className="surface-card p-5 lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold">OpenAI 兼容接口快速接入</h2>
            <button
              type="button"
              onClick={() => handleCopy('snippet', openaiSnippet)}
              className="btn-ghost inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] cursor-pointer"
              style={{ border: '1px solid var(--border-subtle)' }}
            >
              {copiedId === 'snippet' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              复制代码
            </button>
          </div>
          <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            所有外部 SDK / Open WebUI / IDE 请求进入主机后都会受同一套显存与温控防爆门禁保护
          </p>
          <pre
            className="overflow-x-auto rounded-xl p-3.5 font-mono-num text-[11.5px] leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <code>{openaiSnippet}</code>
          </pre>
        </div>
      </div>

      {/* Reserved Backend API/WS Contracts Table */}
      <div className="surface-card p-5 space-y-3">
        <div>
          <h2 className="text-[15px] font-semibold">预留后端对接契约清单（Phase 2 零改 UI 直连）</h2>
          <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            前端已通过 IAiServerClient 抽象，Phase 2 Windows FastAPI 服务按以下契约实现即可完成真机接管
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead>
              <tr
                className="text-[11px] uppercase"
                style={{
                  color: 'var(--text-tertiary)',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <th className="py-2.5 pr-4 font-medium">协议</th>
                <th className="py-2.5 pr-4 font-medium">接口路径</th>
                <th className="py-2.5 pr-4 font-medium">职责说明</th>
                <th className="py-2.5 font-medium text-right">前端契约</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {BACKEND_API_CONTRACTS.map((c) => (
                <tr key={c.path} style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="py-2.5 pr-4 font-mono-num font-semibold" style={{ color: 'var(--accent-blue)' }}>
                    {c.method}
                  </td>
                  <td className="py-2.5 pr-4 font-mono-num">{c.path}</td>
                  <td className="py-2.5 pr-4" style={{ color: 'var(--text-secondary)' }}>
                    {c.purpose}
                  </td>
                  <td className="py-2.5 text-right">
                    <span
                      className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--status-safe-soft)',
                        color: 'var(--status-safe)',
                      }}
                    >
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
