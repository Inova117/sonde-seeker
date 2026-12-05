import type { MriHistoryResponse } from '@sonde/core';
import { formatTimeAgo } from '../lib/format.js';

interface DriftHistoryCardProps {
  history: MriHistoryResponse | null;
}

export function DriftHistoryCard({ history }: DriftHistoryCardProps) {
  if (!history || history.snapshots.length === 0) return null;

  const snaps = history.snapshots;
  const drift = history.latestDrift;
  const w = 360;
  const h = 72;
  const padX = 10;
  const padY = 10;

  const coords = snaps.map((s, idx) => {
    const x = snaps.length === 1 ? w / 2 : padX + (idx / (snaps.length - 1)) * (w - padX * 2);
    const y = padY + (1 - Math.max(0, Math.min(100, s.survivalScore)) / 100) * (h - padY * 2);
    return { x, y, s };
  });

  const linePath = coords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
            Historical Risk Drift
          </div>
          <div className="mt-0.5 text-[11px] text-[#98989F]">
            {snaps.length} persisted snapshot(s)
          </div>
        </div>

        {drift && (
          <span
            className={`font-mono-num text-xs font-semibold ${
              drift.scoreDelta < 0
                ? 'text-[#FF453A]'
                : drift.scoreDelta > 0
                  ? 'text-[#00D084]'
                  : 'text-[#8E8E93]'
            }`}
          >
            {drift.scoreDelta > 0 ? `+${drift.scoreDelta}` : drift.scoreDelta} pts
          </span>
        )}
      </div>

      <div className="mt-3 rounded-xl bg-[#161619] px-2.5 py-2">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-[70px] w-full overflow-visible">
          {[25, 50, 75].map((scoreLine) => {
            const y = padY + (1 - scoreLine / 100) * (h - padY * 2);
            return (
              <line
                key={scoreLine}
                x1={padX}
                x2={w - padX}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
            );
          })}
          {coords.length >= 2 && (
            <path d={linePath} fill="none" stroke="#00D084" strokeWidth={1.8} strokeLinecap="round" />
          )}
          {coords.map((pt) => (
            <circle
              key={`${pt.s.id ?? pt.s.createdAt}`}
              cx={pt.x}
              cy={pt.y}
              r={3}
              fill="#000000"
              stroke={
                pt.s.survivalScore >= 75
                  ? '#00D084'
                  : pt.s.survivalScore >= 52
                    ? '#F59E0B'
                    : '#FF453A'
              }
              strokeWidth={1.8}
            />
          ))}
        </svg>

        {drift && (
          <div className="mt-1.5 flex items-center justify-between border-t border-white/[0.06] pt-1.5 font-mono-num text-[10px] text-[#8E8E93]">
            <span>
              Liq Δ:{' '}
              <strong
                className={
                  (drift.liquidityDeltaPct ?? 0) < -10
                    ? 'text-[#FF453A]'
                    : (drift.liquidityDeltaPct ?? 0) > 5
                      ? 'text-[#00D084]'
                      : 'text-[#FAFAFA]'
                }
              >
                {drift.liquidityDeltaPct !== null
                  ? `${drift.liquidityDeltaPct > 0 ? '+' : ''}${drift.liquidityDeltaPct.toFixed(1)}%`
                  : '—'}
              </strong>
            </span>
            <span>WBI Δ: {drift.washScoreDelta > 0 ? `+${drift.washScoreDelta}` : drift.washScoreDelta}</span>
            <span className="text-[#98989F]">{formatTimeAgo(drift.previousScannedAt)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
