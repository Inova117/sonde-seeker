import type { LiquidityMicrostructureAnalysis, OhlcvCandle, PoolSummary } from '../types.js';

const CANDLES_PER_YEAR: Record<'5m' | '15m' | '1h', number> = {
  '5m': 12 * 24 * 365,
  '15m': 4 * 24 * 365,
  '1h': 24 * 365,
};

/**
 * Computes institutional liquidity microstructure metrics from CoinGecko Onchain
 * multi-pool reserves and OHLCV candlesticks:
 *
 * - Herfindahl-Hirschman Index (HHI) of multi-pool liquidity concentration
 * - Parkinson High-Low Range Volatility Estimator
 * - Amihud Illiquidity Ratio (basis points of absolute return per $1,000 traded)
 */
export function analyzeLiquidityMicrostructure(
  pools: PoolSummary[],
  candles: OhlcvCandle[],
  timeframe: '5m' | '15m' | '1h',
  nowMs: number = Date.now()
): LiquidityMicrostructureAnalysis {
  const sortedPools = [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd);
  const primaryPool = sortedPools[0] ?? null;

  const totalLiquidityUsd = sortedPools.reduce(
    (sum, p) => sum + (Number.isFinite(p.reserveUsd) && p.reserveUsd > 0 ? p.reserveUsd : 0),
    0
  );
  const volume24hUsd = sortedPools.reduce(
    (sum, p) => sum + (Number.isFinite(p.volume24hUsd) && p.volume24hUsd > 0 ? p.volume24hUsd : 0),
    0
  );

  const primaryPoolLiquidityUsd = primaryPool?.reserveUsd ?? 0;
  const primaryPoolSharePct =
    totalLiquidityUsd > 0 ? (primaryPoolLiquidityUsd / totalLiquidityUsd) * 100 : 0;

  let poolConcentrationHhi = 1;
  if (totalLiquidityUsd > 0 && sortedPools.length > 0) {
    poolConcentrationHhi = sortedPools.reduce((sum, p) => {
      const share = Math.max(0, p.reserveUsd) / totalLiquidityUsd;
      return sum + share * share;
    }, 0);
  }

  const turnoverRatio24h = totalLiquidityUsd > 0 ? volume24hUsd / totalLiquidityUsd : 0;

  // Parkinson range volatility estimator:
  // sigma_P = sqrt( (1 / (4 * N * ln(2))) * sum( (ln(H_i / L_i))^2 ) )
  const validRangeCandles = candles.filter(
    (c) => Number.isFinite(c.high) && Number.isFinite(c.low) && c.low > 0 && c.high >= c.low
  );

  let parkinsonVolatilityPct: number | null = null;
  let parkinsonAnnualizedPct: number | null = null;

  if (validRangeCandles.length >= 3) {
    const sumSqLogRange = validRangeCandles.reduce((sum, c) => {
      const ratio = c.high / c.low;
      const logRange = Math.log(ratio);
      return sum + logRange * logRange;
    }, 0);
    const sigmaPerCandle = Math.sqrt(sumSqLogRange / (4 * validRangeCandles.length * Math.LN2));
    parkinsonVolatilityPct = Number((sigmaPerCandle * 100).toFixed(3));
    const annualFactor = Math.sqrt(CANDLES_PER_YEAR[timeframe]);
    parkinsonAnnualizedPct = Number((sigmaPerCandle * annualFactor * 100).toFixed(1));
  }

  // Amihud illiquidity: average(|(close - open) / open| / volumeUsd) scaled to bps per $1,000 traded
  const validAmihudCandles = candles.filter(
    (c) =>
      Number.isFinite(c.open) &&
      Number.isFinite(c.close) &&
      c.open > 0 &&
      Number.isFinite(c.volumeUsd) &&
      c.volumeUsd >= 1
  );

  let amihudBpsPer1kUsd: number | null = null;
  if (validAmihudCandles.length >= 3) {
    // Use trimmed median-friendly average (cap extreme single-candle outliers at 95th percentile)
    const perCandleBps = validAmihudCandles
      .map((c) => {
        const absReturn = Math.abs(c.close - c.open) / c.open;
        // Convert return to bps (x 10_000) per $1,000 volume (x 1_000 / volumeUsd)
        return (absReturn * 10_000 * 1_000) / c.volumeUsd;
      })
      .sort((a, b) => a - b);

    const mid = Math.floor(perCandleBps.length / 2);
    const medianBps =
      perCandleBps.length % 2 === 0
        ? ((perCandleBps[mid - 1] ?? 0) + (perCandleBps[mid] ?? 0)) / 2
        : (perCandleBps[mid] ?? 0);

    amihudBpsPer1kUsd = Number(medianBps.toFixed(2));
  }

  let poolAgeHours: number | null = null;
  if (primaryPool?.poolCreatedAt) {
    const createdMs = Date.parse(primaryPool.poolCreatedAt);
    if (Number.isFinite(createdMs) && createdMs <= nowMs) {
      poolAgeHours = Number(((nowMs - createdMs) / 3_600_000).toFixed(2));
    }
  }

  return {
    poolCount: sortedPools.length,
    totalLiquidityUsd: Number(totalLiquidityUsd.toFixed(2)),
    primaryPoolLiquidityUsd: Number(primaryPoolLiquidityUsd.toFixed(2)),
    primaryPoolSharePct: Number(primaryPoolSharePct.toFixed(2)),
    poolConcentrationHhi: Number(poolConcentrationHhi.toFixed(4)),
    volume24hUsd: Number(volume24hUsd.toFixed(2)),
    turnoverRatio24h: Number(turnoverRatio24h.toFixed(3)),
    parkinsonVolatilityPct,
    parkinsonAnnualizedPct,
    amihudBpsPer1kUsd,
    poolAgeHours,
  };
}
