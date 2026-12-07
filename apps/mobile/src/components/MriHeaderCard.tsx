import type { TokenMriReport } from '@sonde/core';
import {
  formatCompactUsd,
  formatSignedPct,
  formatTimeAgo,
  formatUsdPrice,
  sanitizeDisplayTicker,
} from '../lib/format.js';
import { AttributionBadge } from './AttributionBadge.js';
import { TokenAvatar } from './TokenAvatar.js';

interface MriHeaderCardProps {
  report: TokenMriReport;
  onOpenProofCard: () => void;
}

const VERDICT_META = {
  CLEAR: { stroke: '#00D084', text: 'text-[#00D084]', label: 'Clear' },
  CAUTION: { stroke: '#F59E0B', text: 'text-[#F59E0B]', label: 'Caution' },
  HAZARD: { stroke: '#FF9F0A', text: 'text-[#FF9F0A]', label: 'Hazard' },
  CRITICAL: { stroke: '#FF453A', text: 'text-[#FF453A]', label: 'Critical' },
} as const;

export function MriHeaderCard({ report, onOpenProofCard }: MriHeaderCardProps) {
  const verdict = VERDICT_META[report.survival.verdict];
  const displaySymbol = sanitizeDisplayTicker(report.token.symbol, report.mint);
  const circumference = 2 * Math.PI * 26;
  const dashOffset = circumference * (1 - report.survival.score / 100);
  const change24h = report.primaryPool?.priceChange24hPct ?? null;

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TokenAvatar symbol={displaySymbol} imageUrl={report.token.imageUrl} size="lg" />

          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="truncate text-[18px] font-bold tracking-tight text-[#FAFAFA]">
                {displaySymbol}
              </h2>
              <span className={`font-mono-num text-[11px] font-semibold uppercase ${verdict.text}`}>
                {verdict.label}
              </span>
              {report.survival.custodyProfile === 'centralized_issuer' && (
                <span className="font-mono-num text-[10px] font-medium text-[#F59E0B]">
                  · Centralized Issuer
                </span>
              )}
            </div>
            <div className="truncate text-[12px] text-[#8E8E93]">{report.token.name}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono-num text-[19px] font-bold tracking-tight text-[#FAFAFA]">
                {formatUsdPrice(report.token.priceUsd)}
              </span>
              {change24h !== null && (
                <span
                  className={`font-mono-num text-xs font-medium ${
                    change24h >= 0 ? 'text-[#00D084]' : 'text-[#FF453A]'
                  }`}
                >
                  {formatSignedPct(change24h)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Clean Survival Score SVG Ring */}
        <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
          <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4.5" />
            <circle
              cx="32"
              cy="32"
              r="26"
              fill="none"
              stroke={verdict.stroke}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono-num text-[17px] font-bold leading-none text-[#FAFAFA]">
              {report.survival.score}
            </span>
            <span className="mt-0.5 text-[8px] font-medium uppercase tracking-widest text-[#8E8E93]">
              MRI
            </span>
          </div>
        </div>
      </div>

      {/* 4 Minimal Pillar Meters */}
      <div className="mt-4 grid grid-cols-4 gap-2.5 border-t border-white/[0.06] pt-3.5">
        {[
          { label: 'Exit', val: report.survival.pillars.execution },
          { label: 'Custody', val: report.survival.pillars.custody },
          { label: 'Tape', val: report.survival.pillars.microstructure },
          { label: 'Depth', val: report.survival.pillars.depth },
        ].map((p) => (
          <div key={p.label}>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#8E8E93]">{p.label}</span>
              <span className="font-mono-num font-semibold text-[#FAFAFA]">{p.val}</span>
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                style={{ width: `${p.val}%` }}
                className={`h-full rounded-full ${
                  p.val >= 75 ? 'bg-[#00D084]' : p.val >= 48 ? 'bg-[#F59E0B]' : 'bg-[#FF453A]'
                }`}
              />
            </div>
          </div>
        ))}
      </div>

      {report.survival.hardCapApplied && (
        <div className="mt-3 rounded-xl bg-[#FF453A]/12 px-3 py-2 text-[11px] text-[#FF8A80]">
          <strong className="font-semibold text-[#FF453A]">Circuit Breaker:</strong>{' '}
          {report.survival.hardCapApplied}
        </div>
      )}

      {/* Clean Hairline Footer */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
        <div className="flex items-center gap-2">
          <AttributionBadge tier={report.dataTier} />
          {(report.stale || report.cacheStatus === 'cached_snapshot') && (
            <span className="font-mono-num text-[10px] text-[#F59E0B]">
              · Stale cache {report.cachedAt ? formatTimeAgo(report.cachedAt) : 'snapshot'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono-num text-[10px] text-[#98989F]">
          {report.receiptSha256 && (
            <button
              type="button"
              onClick={onOpenProofCard}
              className="text-[#8E8E93] underline decoration-white/20 underline-offset-2 hover:text-[#FAFAFA]"
            >
              SHA256:{report.receiptSha256.slice(0, 7)}
            </button>
          )}
          <span>MCap {formatCompactUsd(report.token.marketCapUsd ?? report.token.fdvUsd)}</span>
        </div>
      </div>
    </div>
  );
}
