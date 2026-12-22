import React from 'react';
import type { HardwareSnapshot } from '../../types/protocol';

interface VramBarProps {
  gpu: HardwareSnapshot['gpu'];
  safeLimitGb: number;
  projectedAddGb?: number;
  compact?: boolean;
}

export const VramBar: React.FC<VramBarProps> = ({
  gpu,
  safeLimitGb,
  projectedAddGb = 0,
  compact = false,
}) => {
  const total = gpu.vramTotalGb;
  const sysPct = (gpu.vramSystemGb / total) * 100;
  const extPct = (gpu.vramExternalGb / total) * 100;
  const aiPct = ((gpu.vramLoadedModelsGb + gpu.vramReservedTasksGb) / total) * 100;

  const baseUsed = gpu.vramUsedGb;
  const projectedTotal = baseUsed + projectedAddGb;
  const isOverflow = projectedTotal > safeLimitGb;

  const projFitGb = Math.max(0, Math.min(projectedAddGb, Math.max(0, total - baseUsed)));
  const projPct = (projFitGb / total) * 100;
  const safeLinePct = Math.min(100, (safeLimitGb / total) * 100);

  return (
    <div className="w-full">
      <div className="relative">
        <div
          className={`w-full overflow-hidden rounded-full flex gap-[2px] p-[2px] ${compact ? 'h-2.5' : 'h-3'}`}
          style={{ backgroundColor: 'var(--bg-surface-2)' }}
        >
          {sysPct > 0 && (
            <div
              style={{ width: `${sysPct}%`, backgroundColor: 'var(--vram-system)' }}
              className="h-full rounded-full transition-all duration-500"
              title={`系统桌面: ${gpu.vramSystemGb.toFixed(2)} GB`}
            />
          )}
          {extPct > 0 && (
            <div
              style={{ width: `${extPct}%`, backgroundColor: 'var(--vram-external)' }}
              className="h-full rounded-full transition-all duration-500"
              title={`外部进程: ${gpu.vramExternalGb.toFixed(2)} GB`}
            />
          )}
          {aiPct > 0 && (
            <div
              style={{ width: `${aiPct}%`, backgroundColor: 'var(--vram-loaded)' }}
              className="h-full rounded-full transition-all duration-500"
              title={`AI 模型与任务: ${(gpu.vramLoadedModelsGb + gpu.vramReservedTasksGb).toFixed(2)} GB`}
            />
          )}
          {projPct > 0 && (
            <div
              style={{
                width: `${projPct}%`,
                backgroundColor: isOverflow ? 'var(--vram-overflow)' : 'var(--vram-projected)',
              }}
              className="h-full rounded-full transition-all duration-300"
              title={`本次任务预计新增: +${projectedAddGb.toFixed(2)} GB`}
            />
          )}
        </div>

        {/* Crisp Ceiling Marker */}
        <div
          className="absolute -top-1 -bottom-1 w-[1.5px] pointer-events-none"
          style={{
            left: `${safeLinePct}%`,
            backgroundColor: isOverflow ? 'var(--status-danger-dot)' : 'var(--text-tertiary)',
          }}
          title={`安全显存红线: ${safeLimitGb.toFixed(1)} GB`}
        />
      </div>

      {!compact && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-3" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[3px]" style={{ backgroundColor: 'var(--vram-loaded)' }} />
              AI 驻留{' '}
              <span className="font-mono-num font-medium" style={{ color: 'var(--text-primary)' }}>
                {(gpu.vramLoadedModelsGb + gpu.vramReservedTasksGb).toFixed(1)}G
              </span>
            </span>
            {gpu.vramExternalGb > 0.05 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[3px]" style={{ backgroundColor: 'var(--vram-external)' }} />
                外部 <span className="font-mono-num">{gpu.vramExternalGb.toFixed(1)}G</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[3px]" style={{ backgroundColor: 'var(--vram-system)' }} />
              桌面 <span className="font-mono-num">{gpu.vramSystemGb.toFixed(1)}G</span>
            </span>
            {projectedAddGb > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-[3px]"
                  style={{
                    backgroundColor: isOverflow ? 'var(--vram-overflow)' : 'var(--vram-projected)',
                  }}
                />
                本次新增 <span className="font-mono-num font-medium">+{projectedAddGb.toFixed(1)}G</span>
              </span>
            )}
          </div>
          <span
            className="font-mono-num font-medium"
            style={{ color: isOverflow ? 'var(--status-danger)' : 'var(--text-tertiary)' }}
          >
            安全红线 {safeLimitGb.toFixed(1)} / {total.toFixed(0)} GB
          </span>
        </div>
      )}
    </div>
  );
};
