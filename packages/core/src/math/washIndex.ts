import type { PoolTrade, WashIndexAnalysis } from '../types.js';

const USD_SIZE_BUCKETS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000];

function bucketIndex(volumeUsd: number): number {
  for (let i = 0; i < USD_SIZE_BUCKETS.length; i++) {
    const threshold = USD_SIZE_BUCKETS[i];
    if (threshold !== undefined && volumeUsd < threshold) {
      return i;
    }
  }
  return USD_SIZE_BUCKETS.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes empirical wash-trade & bot-churn forensics directly on live
 * CoinGecko Onchain `/trades` tape data.
 *
 * Metrics:
 * 1. Normalized Shannon Entropy of log-spaced USD trade sizes (0..1)
 * 2. Unique Trader Ratio = uniqueWallets / totalTrades
 * 3. Ping-Pong Loop Ratio = wallets executing both buy & sell with >=75% size symmetry
 * 4. Inter-arrival Burstiness Index B = (sigma - mu) / (sigma + mu)
 * 5. CoinGecko Anomalous Trade Ratio
 */
export function analyzeWashIndex(trades: PoolTrade[]): WashIndexAnalysis {
  const validTrades = trades.filter(
    (t) => Number.isFinite(t.volumeUsd) && t.volumeUsd > 0 && t.traderAddress.length > 0
  );

  const sampleSize = validTrades.length;
  if (sampleSize < 5) {
    return {
      sampleSize,
      uniqueTraders: new Set(validTrades.map((t) => t.traderAddress)).size,
      uniqueTraderRatio: sampleSize > 0 ? new Set(validTrades.map((t) => t.traderAddress)).size / sampleSize : 0,
      sizeEntropyNormalized: 0,
      pingPongWalletRatio: 0,
      pingPongVolumeShare: 0,
      anomalousTradeRatio: 0,
      burstinessIndex: 0,
      washScore: 0,
      classification: 'insufficient_data',
    };
  }

  // 1. Trade size Shannon entropy across 12 log-spaced buckets
  const totalBuckets = USD_SIZE_BUCKETS.length + 1;
  const counts = new Array<number>(totalBuckets).fill(0);
  let totalVolumeUsd = 0;
  let anomalousCount = 0;

  const walletStats = new Map<string, { buyUsd: number; sellUsd: number; count: number }>();

  for (const trade of validTrades) {
    const idx = bucketIndex(trade.volumeUsd);
    counts[idx] = (counts[idx] ?? 0) + 1;
    totalVolumeUsd += trade.volumeUsd;
    if (trade.isAnomalous) anomalousCount += 1;

    const existing = walletStats.get(trade.traderAddress) ?? { buyUsd: 0, sellUsd: 0, count: 0 };
    if (trade.kind === 'buy') {
      existing.buyUsd += trade.volumeUsd;
    } else {
      existing.sellUsd += trade.volumeUsd;
    }
    existing.count += 1;
    walletStats.set(trade.traderAddress, existing);
  }

  let shannonH = 0;
  for (const c of counts) {
    if (c > 0) {
      const p = c / sampleSize;
      shannonH -= p * Math.log2(p);
    }
  }
  const maxEntropy = Math.log2(totalBuckets);
  const sizeEntropyNormalized = maxEntropy > 0 ? clamp(shannonH / maxEntropy, 0, 1) : 0;

  // 2. Wallet uniqueness & ping-pong wash loop detection
  const uniqueTraders = walletStats.size;
  const uniqueTraderRatio = clamp(uniqueTraders / sampleSize, 0, 1);

  let pingPongWallets = 0;
  let pingPongVolumeUsd = 0;

  for (const stat of walletStats.values()) {
    if (stat.buyUsd > 0 && stat.sellUsd > 0) {
      const minSide = Math.min(stat.buyUsd, stat.sellUsd);
      const maxSide = Math.max(stat.buyUsd, stat.sellUsd);
      const symmetry = maxSide > 0 ? minSide / maxSide : 0;
      if (symmetry >= 0.72) {
        pingPongWallets += 1;
        pingPongVolumeUsd += stat.buyUsd + stat.sellUsd;
      }
    }
  }

  const pingPongWalletRatio = uniqueTraders > 0 ? clamp(pingPongWallets / uniqueTraders, 0, 1) : 0;
  const pingPongVolumeShare = totalVolumeUsd > 0 ? clamp(pingPongVolumeUsd / totalVolumeUsd, 0, 1) : 0;
  const anomalousTradeRatio = clamp(anomalousCount / sampleSize, 0, 1);

  // 3. Inter-arrival burstiness index B = (sigma - mu) / (sigma + mu)
  const timestampsMs = validTrades
    .map((t) => Date.parse(t.timestamp))
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);

  let burstinessIndex = 0;
  if (timestampsMs.length >= 3) {
    const deltas: number[] = [];
    for (let i = 1; i < timestampsMs.length; i++) {
      const prev = timestampsMs[i - 1];
      const curr = timestampsMs[i];
      if (prev !== undefined && curr !== undefined) {
        deltas.push(Math.max(0, (curr - prev) / 1000));
      }
    }
    if (deltas.length > 0) {
      const mean = deltas.reduce((acc, d) => acc + d, 0) / deltas.length;
      const variance = deltas.reduce((acc, d) => acc + (d - mean) ** 2, 0) / deltas.length;
      const std = Math.sqrt(variance);
      if (std + mean > 0) {
        burstinessIndex = clamp((std - mean) / (std + mean), -1, 1);
      }
    }
  }

  // 4. Transparent composite Wash-Trade & Bot Churn Score (0..100)
  // Low unique-trader ratio -> strong concentration of repeat actors
  const uniquenessPenalty = clamp((0.68 - uniqueTraderRatio) / 0.63, 0, 1) * 32;
  // Low trade-size entropy -> repetitive fixed-size bot orders
  const entropyPenalty = clamp((0.62 - sizeEntropyNormalized) / 0.55, 0, 1) * 26;
  // Ping-pong volume share -> direct buy+sell wash recycling by same addresses
  const pingPongPenalty = clamp(pingPongVolumeShare / 0.65, 0, 1) * 28;
  // Anomalous trade ratio & extreme robotic periodicity (burstiness < -0.35) or burst swarms (> 0.65)
  const anomalyPenalty = clamp(anomalousTradeRatio / 0.15, 0, 1) * 10;
  const cadencePenalty =
    burstinessIndex < -0.35
      ? clamp((-0.35 - burstinessIndex) / 0.65, 0, 1) * 4
      : burstinessIndex > 0.7
        ? clamp((burstinessIndex - 0.7) / 0.3, 0, 1) * 4
        : 0;

  const washScore = Math.round(
    clamp(uniquenessPenalty + entropyPenalty + pingPongPenalty + anomalyPenalty + cadencePenalty, 0, 100)
  );

  let classification: WashIndexAnalysis['classification'];
  if (washScore >= 68) {
    classification = 'severe_wash_suspected';
  } else if (washScore >= 45) {
    classification = 'elevated_bot_activity';
  } else if (washScore >= 25) {
    classification = 'mixed';
  } else {
    classification = 'organic';
  }

  return {
    sampleSize,
    uniqueTraders,
    uniqueTraderRatio: Number(uniqueTraderRatio.toFixed(4)),
    sizeEntropyNormalized: Number(sizeEntropyNormalized.toFixed(4)),
    pingPongWalletRatio: Number(pingPongWalletRatio.toFixed(4)),
    pingPongVolumeShare: Number(pingPongVolumeShare.toFixed(4)),
    anomalousTradeRatio: Number(anomalousTradeRatio.toFixed(4)),
    burstinessIndex: Number(burstinessIndex.toFixed(4)),
    washScore,
    classification,
  };
}
