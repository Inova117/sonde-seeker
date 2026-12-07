import type { PoolSummary, RadarItem } from '@sonde/core';
import {
  formatAgeHours,
  formatCompactUsd,
  formatSignedPct,
  formatUsdPrice,
  sanitizeDisplayTicker,
} from '../lib/format.js';
import { TokenAvatar } from './TokenAvatar.js';

interface TokenRowProps {
  item: RadarItem;
  onSelect: (mint: string, pool: PoolSummary) => void;
}

/**
 * Reconstructs a real 5-point normalized trajectory sparkline from CoinGecko's
 * live 24h -> 6h -> 1h -> 5m -> spot price change percentages.
 */
function MiniTrendSparkline({
  p24,
  p6,
  p1,
  p5,
  positive,
}: {
  p24: number | null;
  p6: number | null;
  p1: number | null;
  p5: number | null;
  positive: boolean;
}) {
  const fromPct = (pct: number | null) => {
    if (pct === null || !Number.isFinite(pct) || pct <= -99) return 1;
    return 1 / (1 + pct / 100);
  };

  const pts = [fromPct(p24), fromPct(p6), fromPct(p1), fromPct(p5), 1];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 0.01;
  const w = 44;
  const h = 20;

  const d = pts
    .map((v, i) => {
      const x = (i / (pts.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden="true">
      <path
        d={d}
        fill="none"
        stroke={positive ? '#00D084' : '#FF453A'}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TokenRow({ item, onSelect }: TokenRowProps) {
  const { pool, poolAgeHours, turnover24h } = item;
  const displaySymbol = sanitizeDisplayTicker(pool.baseSymbol, pool.baseMint);
  const change = pool.priceChange24hPct ?? pool.priceChange1hPct;
  const isPos = change === null || change >= 0;

  // Maximum 1 clean editorial signal (zero pill soup)
  let signalText: string | null = null;
  let signalClass = 'text-[#8E8E93]';
  if (pool.reserveUsd < 15_000) {
    signalText = 'Thin liq';
    signalClass = 'text-[#FF453A]';
  } else if (turnover24h >= 12) {
    signalText = `${Math.round(turnover24h)}× churn`;
    signalClass = 'text-[#F59E0B]';
  } else if (poolAgeHours !== null && poolAgeHours < 6) {
    signalText = `${poolAgeHours.toFixed(1)}h new`;
    signalClass = 'text-[#F59E0B]';
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(pool.baseMint, pool)}
      className="flex min-h-[64px] w-full items-center gap-3 border-b border-white/[0.06] px-4 py-3 text-left transition-colors active:bg-white/[0.04] hover:bg-white/[0.025]"
    >
      {/* 36px resilient zero-broken-image avatar */}
      <TokenAvatar symbol={displaySymbol} imageUrl={pool.baseImageUrl} size="md" />

      {/* Left: Symbol + single clean metadata line */}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[15px] font-semibold tracking-tight text-[#FAFAFA]">
            {displaySymbol}
          </span>
          {signalText && (
            <span className={`shrink-0 font-mono-num text-[10px] font-medium ${signalClass}`}>
              {signalText}
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#8E8E93]">
          {pool.dexName} · Liq {formatCompactUsd(pool.reserveUsd)}
          {poolAgeHours !== null ? ` · ${formatAgeHours(poolAgeHours)}` : ''}
        </div>
      </div>

      {/* Micro trend sparkline */}
      <MiniTrendSparkline
        p24={pool.priceChange24hPct}
        p6={pool.priceChange6hPct}
        p1={pool.priceChange1hPct}
        p5={pool.priceChange5mPct}
        positive={isPos}
      />

      {/* Right: Tabular price & 24h delta */}
      <div className="w-[82px] shrink-0 text-right">
        <div className="font-mono-num text-[13px] font-semibold text-[#FAFAFA]">
          {formatUsdPrice(pool.priceUsd)}
        </div>
        <div
          className={`mt-0.5 font-mono-num text-[11px] font-medium ${
            change === null ? 'text-[#98989F]' : isPos ? 'text-[#00D084]' : 'text-[#FF453A]'
          }`}
        >
          {formatSignedPct(change)}
        </div>
      </div>
    </button>
  );
}
