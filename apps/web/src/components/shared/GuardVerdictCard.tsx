import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import React from 'react';
import type { GuardCheckResult, GuardSuggestion } from '../../types/protocol';

interface GuardVerdictCardProps {
  guard: GuardCheckResult;
  onApplySuggestion?: (s: GuardSuggestion) => void;
}

export const GuardVerdictCard: React.FC<GuardVerdictCardProps> = ({ guard, onApplySuggestion }) => {
  const isBlocked = !guard.allowed;
  const isCaution = guard.allowed && (guard.riskLevel === 'caution' || guard.willQueue);

  const toneBg = isBlocked
    ? 'var(--status-danger-soft)'
    : isCaution
      ? 'var(--status-warn-soft)'
      : 'var(--status-safe-soft)';

  const toneColor = isBlocked
    ? 'var(--status-danger)'
    : isCaution
      ? 'var(--status-warn)'
      : 'var(--status-safe)';

  return (
    <div
      className="rounded-2xl p-4 transition-all duration-200"
      style={{
        backgroundColor: toneBg,
        border: `1px solid ${isBlocked ? 'rgba(248,113,113,0.28)' : isCaution ? 'rgba(251,191,36,0.25)' : 'rgba(52,211,153,0.22)'}`,
      }}
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 shrink-0" style={{ color: toneColor }}>
          {isBlocked ? (
            <ShieldAlert className="h-4 w-4" />
          ) : guard.willQueue ? (
            <Clock className="h-4 w-4" />
          ) : isCaution ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold" style={{ color: toneColor }}>
              {isBlocked
                ? '存在性能风险 · 已禁止执行'
                : guard.willQueue
                  ? '安全串行排队 · 显存释放后自动启动'
                  : isCaution
                    ? '资源接近上限 · 允许谨慎执行'
                    : '硬件检查通过 · 可安全执行'}
            </p>
          </div>

          {guard.blockers.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {guard.blockers.map((b, idx) => (
                <li
                  key={`${b.code}-${idx}`}
                  className="text-[12px] leading-relaxed"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <span className="font-medium">{b.title}：</span>
                  <span style={{ color: 'var(--text-secondary)' }}>{b.detail}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              预计显存占用{' '}
              <span className="font-mono-num font-medium" style={{ color: 'var(--text-primary)' }}>
                {guard.projectedVramGb.toFixed(1)} / {guard.vramSafeLimitGb.toFixed(1)} GB
              </span>
              ，内存占用{' '}
              <span className="font-mono-num font-medium" style={{ color: 'var(--text-primary)' }}>
                {guard.projectedRamGb.toFixed(1)} / {guard.ramSafeLimitGb.toFixed(0)} GB
              </span>
              ，温控状态正常。
            </p>
          )}

          {guard.suggestions.length > 0 && onApplySuggestion && (
            <div className="mt-3 flex flex-wrap gap-2">
              {guard.suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onApplySuggestion(s)}
                  className="inline-flex items-start gap-1.5 rounded-xl px-3 py-1.5 text-left text-[11.5px] leading-snug font-medium transition-all hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  {s.action === 'unload-model' ? (
                    <Trash2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
