import { useMemo, useState } from 'react';
import type { OhlcvCandle } from '@sonde/core';
import { formatCompactUsd, formatUsdPrice } from '../lib/format.js';

interface CandlestickChartProps {
  candles: OhlcvCandle[];
  timeframe: '5m' | '15m' | '1h';
  onTimeframeChange: (tf: '5m' | '15m' | '1h') => void;
  parkinsonVolatilityPct: number | null;
  loading?: boolean;
}

export function CandlestickChart({
  candles,
  timeframe,
  onTimeframeChange,
  parkinsonVolatilityPct,
  loading = false,
}: CandlestickChartProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const visibleCandles = useMemo(() => candles.slice(-48), [candles]);

  const metrics = useMemo(() => {
    if (visibleCandles.length === 0) return null;
    let minLow = Number.POSITIVE_INFINITY;
    let maxHigh = Number.NEGATIVE_INFINITY;
    let maxVol = 0;

    for (const c of visibleCandles) {
      if (c.low < minLow) minLow = c.low;
      if (c.high > maxHigh) maxHigh = c.high;
      if (c.volumeUsd > maxVol) maxVol = c.volumeUsd;
    }
    const pad = (maxHigh - minLow) * 0.08 || maxHigh * 0.02 || 0.000001;
    return { min: Math.max(0, minLow - pad), max: maxHigh + pad, maxVol: maxVol || 1 };
  }, [visibleCandles]);

  const inspected =
    activeIdx !== null && visibleCandles[activeIdx]
      ? visibleCandles[activeIdx]
      : (visibleCandles[visibleCandles.length - 1] ?? null);

  const width = 380;
  const priceHeight = 148;
  const volHeight = 30;
  const totalHeight = priceHeight + volHeight + 10;

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
            OHLCV Price Structure
          </div>
          {inspected && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono-num text-[11px] text-[#8E8E93]">
              <span>O {formatUsdPrice(inspected.open)}</span>
              <span>H {formatUsdPrice(inspected.high)}</span>
              <span>L {formatUsdPrice(inspected.low)}</span>
              <span className="font-semibold text-[#FAFAFA]">C {formatUsdPrice(inspected.close)}</span>
              <span>V {formatCompactUsd(inspected.volumeUsd)}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 rounded-lg bg-[#161619] p-0.5">
          {(['5m', '15m', '1h'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange(tf)}
              className={`rounded-md px-2 py-1 font-mono-num text-[11px] font-medium transition-colors ${
                timeframe === tf ? 'bg-white/[0.12] text-[#FAFAFA]' : 'text-[#8E8E93] hover:text-[#FAFAFA]'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-3">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-black/70 backdrop-blur-[1px]">
            <span className="font-mono-num text-xs text-[#8E8E93]">Refreshing candles…</span>
          </div>
        )}

        {!metrics || visibleCandles.length === 0 ? (
          <div className="flex h-[180px] items-center justify-center rounded-xl bg-[#161619] text-xs text-[#98989F]">
            No recent OHLCV candles returned for this pool
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${totalHeight}`}
            className="h-[188px] w-full touch-none select-none overflow-visible"
            onMouseLeave={() => setActiveIdx(null)}
          >
            {[0.2, 0.5, 0.8].map((frac) => (
              <line
                key={frac}
                x1={0}
                x2={width}
                y1={frac * priceHeight}
                y2={frac * priceHeight}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
            ))}

            {visibleCandles.map((c, idx) => {
              const step = width / Math.max(visibleCandles.length, 1);
              const cx = idx * step + step / 2;
              const bodyW = Math.max(2.2, Math.min(6, step * 0.6));
              const range = metrics.max - metrics.min || 1;
              const toY = (val: number) => priceHeight - ((val - metrics.min) / range) * priceHeight;

              const color = c.close >= c.open ? '#00D084' : '#FF453A';
              const bodyTop = Math.min(toY(c.open), toY(c.close));
              const bodyH = Math.max(1.5, Math.abs(toY(c.close) - toY(c.open)));
              const barH = Math.max(1.5, (c.volumeUsd / metrics.maxVol) * volHeight);
              const isActive = activeIdx === idx;

              return (
                <g
                  key={c.timestamp}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onTouchStart={() => setActiveIdx(idx)}
                >
                  {isActive && (
                    <line
                      x1={cx}
                      x2={cx}
                      y1={0}
                      y2={totalHeight}
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth={1}
                    />
                  )}
                  <line x1={cx} x2={cx} y1={toY(c.high)} y2={toY(c.low)} stroke={color} strokeWidth={1.1} />
                  <rect x={cx - bodyW / 2} y={bodyTop} width={bodyW} height={bodyH} rx={1} fill={color} />
                  <rect
                    x={cx - bodyW / 2}
                    y={totalHeight - barH}
                    width={bodyW}
                    height={barH}
                    rx={1}
                    fill={color}
                    opacity={isActive ? 0.65 : 0.22}
                  />
                  <rect x={idx * step} y={0} width={step} height={totalHeight} fill="transparent" />
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[10px] text-[#98989F]">
        <span>
          Parkinson Vol ({timeframe}):{' '}
          <strong className="font-mono-num text-[#FAFAFA]">
            {parkinsonVolatilityPct !== null ? `${parkinsonVolatilityPct.toFixed(2)}%` : '—'}
          </strong>
        </span>
        <span>Data by CoinGecko API</span>
      </div>
    </div>
  );
}
