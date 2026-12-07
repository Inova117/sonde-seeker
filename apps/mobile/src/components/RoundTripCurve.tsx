import type { RoundTripAnalysis } from '@sonde/core';
import { formatCompactUsd } from '../lib/format.js';

interface RoundTripCurveProps {
  analysis: RoundTripAnalysis;
}

const VERDICT_META: Record<RoundTripAnalysis['verdict'], { label: string; color: string }> = {
  clean: { label: 'Clean Exit', color: 'text-[#00D084]' },
  moderate_slippage: { label: 'Moderate Friction', color: 'text-[#F59E0B]' },
  steep_cliff: { label: 'Steep Exit Cliff', color: 'text-[#FF453A]' },
  asymmetric_trap: { label: 'Asymmetric Trap', color: 'text-[#FF453A]' },
  unsellable: { label: 'Unsellable Trap', color: 'text-[#FF453A]' },
  evidence_unavailable: { label: 'Evidence Unavail', color: 'text-[#F59E0B]' },
  unavailable: { label: 'No Jupiter Route', color: 'text-[#8E8E93]' },
};

export function RoundTripCurve({ analysis }: RoundTripCurveProps) {
  const meta = VERDICT_META[analysis.verdict];
  const validPoints = analysis.points.filter((p) => p.roundTripLossPct !== null);
  const maxLoss = Math.max(
    6,
    ...validPoints.map((p) => p.roundTripLossPct ?? 0),
    ...validPoints.map((p) => p.buyPriceImpactPct ?? 0)
  );
  const yCeiling = Math.min(100, Math.ceil(maxLoss * 1.18));

  const w = 360;
  const h = 132;
  const padL = 30;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (idx: number) =>
    analysis.points.length <= 1
      ? padL + plotW / 2
      : padL + (idx / (analysis.points.length - 1)) * plotW;
  const toY = (pct: number) =>
    padT + plotH - (Math.min(yCeiling, Math.max(0, pct)) / yCeiling) * plotH;

  const rtCoords = analysis.points
    .map((p, idx) =>
      p.roundTripLossPct !== null ? { x: toX(idx), y: toY(p.roundTripLossPct), p } : null
    )
    .filter((v): v is { x: number; y: number; p: (typeof analysis.points)[number] } => v !== null);

  const buyCoords = analysis.points
    .map((p, idx) =>
      p.buyPriceImpactPct !== null ? { x: toX(idx), y: toY(p.buyPriceImpactPct), p } : null
    )
    .filter((v): v is { x: number; y: number; p: (typeof analysis.points)[number] } => v !== null);

  const rtPath = rtCoords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
  const buyPath = buyCoords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
  const fivePctY = toY(5);

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
            Exit-Before-You-Enter Curve
          </div>
          <p className="mt-0.5 text-[11px] text-[#98989F]">
            Live Jupiter v1 dual-leg probe (SOL → Token → SOL)
          </p>
        </div>
        <span className={`shrink-0 font-mono-num text-[11px] font-semibold uppercase ${meta.color}`}>
          {meta.label}
        </span>
      </div>

      {/* Key KPIs */}
      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-[#161619] px-3 py-2.5">
          <div className="text-[10px] text-[#8E8E93]">1 SOL Exit</div>
          <div
            className={`mt-0.5 font-mono-num text-sm font-semibold ${
              analysis.referenceLoss1SolPct === null
                ? 'text-[#8E8E93]'
                : analysis.referenceLoss1SolPct <= 2.5
                  ? 'text-[#00D084]'
                  : analysis.referenceLoss1SolPct <= 6
                    ? 'text-[#F59E0B]'
                    : 'text-[#FF453A]'
            }`}
          >
            {analysis.referenceLoss1SolPct !== null
              ? `-${analysis.referenceLoss1SolPct.toFixed(2)}%`
              : analysis.isUnsellableTrap
                ? 'Blocked'
                : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-[#161619] px-3 py-2.5">
          <div className="text-[10px] text-[#8E8E93]">Max ≤2% RT</div>
          <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#FAFAFA]">
            {analysis.maxSafeSizeSol2Pct !== null ? `${analysis.maxSafeSizeSol2Pct} SOL` : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-[#161619] px-3 py-2.5">
          <div className="text-[10px] text-[#8E8E93]">Max ≤5% RT</div>
          <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#FAFAFA]">
            {analysis.maxSafeSizeSol5Pct !== null ? `${analysis.maxSafeSizeSol5Pct} SOL` : '—'}
          </div>
        </div>
      </div>

      {rtCoords.length > 0 ? (
        <div className="mt-3.5">
          <svg viewBox={`0 0 ${w} ${h}`} className="h-[136px] w-full overflow-visible">
            {[0, Math.round(yCeiling / 2), yCeiling].map((val) => {
              const y = toY(val);
              return (
                <g key={val}>
                  <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="rgba(255,255,255,0.06)" />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill="#98989F"
                    fontSize={9}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {val}%
                  </text>
                </g>
              );
            })}

            {yCeiling >= 5 && (
              <g>
                <line
                  x1={padL}
                  x2={w - padR}
                  y1={fivePctY}
                  y2={fivePctY}
                  stroke="#F59E0B"
                  strokeOpacity={0.5}
                  strokeDasharray="3 3"
                />
                <text
                  x={w - padR}
                  y={fivePctY - 3}
                  textAnchor="end"
                  fill="#F59E0B"
                  fontSize={8.5}
                  fontFamily="JetBrains Mono, monospace"
                >
                  5% guard
                </text>
              </g>
            )}

            {buyCoords.length >= 2 && (
              <path d={buyPath} fill="none" stroke="#8E8E93" strokeWidth={1.4} strokeDasharray="3 3" />
            )}

            {rtCoords.length >= 2 && (
              <path d={rtPath} fill="none" stroke="#FF453A" strokeWidth={2} strokeLinecap="round" />
            )}

            {analysis.points.map((pt, idx) => {
              const x = toX(idx);
              return (
                <g key={pt.sizeSol}>
                  <text
                    x={x}
                    y={h - 5}
                    textAnchor="middle"
                    fill="#8E8E93"
                    fontSize={9.5}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pt.sizeSol} SOL
                  </text>
                  {pt.roundTripLossPct !== null && (
                    <circle
                      cx={x}
                      cy={toY(pt.roundTripLossPct)}
                      r={3.2}
                      fill="#000000"
                      stroke="#FF453A"
                      strokeWidth={1.8}
                    />
                  )}
                </g>
              );
            })}
          </svg>

          <div className="mt-1 flex items-center justify-between text-[10px] text-[#98989F]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-[#FF453A]" /> Round-Trip Loss
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 border-t border-dashed border-[#8E8E93]" /> Buy Impact
              </span>
            </div>
            <span className="font-mono-num">SOL ${analysis.solPriceUsd.toFixed(2)}</span>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-xl bg-[#161619] p-3 text-center text-xs text-[#8E8E93]">
          {analysis.isUnsellableTrap
            ? 'Critical: Buy quotes succeed, but Jupiter cannot route an exit back to SOL.'
            : 'No live two-way Jupiter route currently available for this mint.'}
        </div>
      )}

      {analysis.points.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-xl bg-[#161619]">
          <table className="w-full text-left font-mono-num text-[11px]">
            <thead>
              <tr className="border-b border-white/[0.06] text-[10px] text-[#98989F]">
                <th className="px-3 py-2 font-medium">Size</th>
                <th className="px-2 py-2 text-right font-medium">Buy</th>
                <th className="px-2 py-2 text-right font-medium">RT Loss</th>
                <th className="px-3 py-2 text-right font-medium">Return</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {analysis.points.map((pt) => (
                <tr key={pt.sizeSol}>
                  <td className="px-3 py-2 text-[#FAFAFA]">
                    {pt.sizeSol} SOL{' '}
                    <span className="text-[10px] text-[#98989F]">({formatCompactUsd(pt.sizeUsd)})</span>
                  </td>
                  <td className="px-2 py-2 text-right text-[#8E8E93]">
                    {pt.buyPriceImpactPct !== null ? `${pt.buyPriceImpactPct.toFixed(2)}%` : '—'}
                  </td>
                  <td
                    className={`px-2 py-2 text-right font-semibold ${
                      pt.roundTripLossPct === null
                        ? 'text-[#FF453A]'
                        : pt.roundTripLossPct <= 2.5
                          ? 'text-[#00D084]'
                          : pt.roundTripLossPct <= 6
                            ? 'text-[#F59E0B]'
                            : 'text-[#FF453A]'
                    }`}
                  >
                    {pt.roundTripLossPct !== null
                      ? `-${pt.roundTripLossPct.toFixed(2)}%`
                      : pt.buySuccess
                        ? 'NO EXIT'
                        : 'NO ROUTE'}
                  </td>
                  <td className="px-3 py-2 text-right text-[#8E8E93]">
                    {pt.solReturned !== null ? `${pt.solReturned.toFixed(3)} SOL` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
