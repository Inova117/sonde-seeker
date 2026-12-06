import type {
  LiquidityMicrostructureAnalysis,
  RiskFlag,
  RoundTripAnalysis,
  WashIndexAnalysis,
} from '../types.js';
import { hasInstitutionalJupiterExit } from './executionCustodyPillars.js';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function scoreMicrostructurePillar(
  washIndex: WashIndexAnalysis,
  flags: RiskFlag[],
  roundTrip?: RoundTripAnalysis
): number {
  if (washIndex.classification === 'insufficient_data') {
    const deepJupiterVerified = hasInstitutionalJupiterExit(roundTrip, 1.0);
    flags.push({
      id: 'micro-thin-tape',
      severity: 'warning',
      pillar: 'microstructure',
      title: 'Sparse Recent Trade Tape',
      detail: deepJupiterVerified
        ? `Only ${washIndex.sampleSize} recent trades captured (rate-limited feed), while live Jupiter large-order depth verified tight execution.`
        : `Only ${washIndex.sampleSize} recent trades captured; insufficient tape depth to confirm organic flow.`,
    });
    return deepJupiterVerified ? 72 : 52;
  }

  const score = Math.round(clamp(100 - washIndex.washScore, 0, 100));
  if (washIndex.washScore >= 68) {
    flags.push({
      id: 'micro-wash-severe',
      severity: 'critical',
      pillar: 'microstructure',
      title: 'Severe Wash / Bot Churn Fingerprint',
      detail: `Wash Index ${washIndex.washScore}/100: ${(washIndex.uniqueTraderRatio * 100).toFixed(0)}% unique wallets, ${(washIndex.pingPongVolumeShare * 100).toFixed(0)}% ping-pong recycled volume.`,
      metricValue: `WBI ${washIndex.washScore}`,
    });
  } else if (washIndex.washScore >= 45) {
    flags.push({
      id: 'micro-wash-elevated',
      severity: 'warning',
      pillar: 'microstructure',
      title: 'Elevated Automated / Loop Trading',
      detail: `Wash Index ${washIndex.washScore}/100 across ${washIndex.sampleSize} live swaps (${washIndex.uniqueTraders} unique wallets).`,
      metricValue: `WBI ${washIndex.washScore}`,
    });
  } else {
    flags.push({
      id: 'micro-organic',
      severity: 'positive',
      pillar: 'microstructure',
      title: 'Organic Trade-Tape Entropy',
      detail: `${washIndex.uniqueTraders} unique traders across ${washIndex.sampleSize} recent swaps (entropy ${(washIndex.sizeEntropyNormalized * 100).toFixed(0)}%).`,
      metricValue: `WBI ${washIndex.washScore}`,
    });
  }

  return score;
}

export function scoreDepthPillar(
  liquidity: LiquidityMicrostructureAnalysis,
  flags: RiskFlag[],
  roundTrip?: RoundTripAnalysis
): number {
  const liq = liquidity.totalLiquidityUsd;
  const inferredFromJupiter =
    liquidity.liquidityProvenance === 'jupiter-depth-inferred' ||
    (liq <= 0 &&
      liquidity.poolCount === 0 &&
      hasInstitutionalJupiterExit(roundTrip, 1.0));

  let score: number;
  if (inferredFromJupiter) {
    const largeProbe = roundTrip?.points
      .filter((p) => p.sizeSol >= 5 && p.sellSuccess && p.roundTripLossPct !== null)
      .sort((a, b) => b.sizeSol - a.sizeSol)[0];
    const refLoss = largeProbe?.roundTripLossPct ?? roundTrip?.referenceLoss1SolPct ?? 0.5;
    score = refLoss <= 0.25 ? 90 : 82;
    flags.push({
      id: 'depth-jupiter-inferred',
      severity: 'positive',
      pillar: 'depth',
      title: 'Institutional Depth Inferred via Jupiter',
      detail: `CoinGecko pool reserves temporarily unavailable; live Jupiter large-order round-trip confirmed ${refLoss.toFixed(2)}% exit friction.`,
      metricValue: `${refLoss.toFixed(2)}% RT`,
    });
  } else {
    score =
      liq >= 1_000_000
        ? 95
        : liq >= 250_000
          ? 84
          : liq >= 75_000
            ? 70
            : liq >= 25_000
              ? 52
              : liq >= 10_000
                ? 34
                : 15;

    if (liq < 20_000) {
      flags.push({
        id: 'depth-thin-liq',
        severity: 'critical',
        pillar: 'depth',
        title: 'Fragile Sub-$20k Liquidity Pool',
        detail: `Combined on-chain reserves total $${Math.round(liq).toLocaleString('en-US')}. Single whale exits can collapse price.`,
        metricValue: `$${Math.round(liq).toLocaleString('en-US')}`,
      });
    } else if (liq >= 250_000) {
      flags.push({
        id: 'depth-deep-liq',
        severity: 'positive',
        pillar: 'depth',
        title: 'Deep Multi-Pool Liquidity',
        detail: `$${Math.round(liq).toLocaleString('en-US')} total reserves across ${liquidity.poolCount} Solana pool(s).`,
        metricValue: `$${(liq / 1000).toFixed(0)}k`,
      });
    }
  }

  if (liquidity.amihudBpsPer1kUsd !== null && liquidity.amihudBpsPer1kUsd > 45) {
    score -= 15;
    flags.push({
      id: 'depth-amihud-high',
      severity: 'warning',
      pillar: 'depth',
      title: 'High Amihud Price-Impact Sensitivity',
      detail: `Median price moves ${liquidity.amihudBpsPer1kUsd.toFixed(1)} bps per $1,000 traded on recent candles.`,
      metricValue: `${liquidity.amihudBpsPer1kUsd.toFixed(0)} bps/$1k`,
    });
  }

  if (liquidity.poolAgeHours !== null && liquidity.poolAgeHours < 6) {
    score -= 12;
    flags.push({
      id: 'depth-fresh-pool',
      severity: 'warning',
      pillar: 'depth',
      title: 'Ultra-Fresh Pool Launch (<6h)',
      detail: `Primary pool deployed ${liquidity.poolAgeHours.toFixed(1)}h ago; high early volatility regime.`,
      metricValue: `${liquidity.poolAgeHours.toFixed(1)}h`,
    });
  } else if (
    liquidity.poolAgeHours !== null &&
    liquidity.poolAgeHours < 24 &&
    liquidity.turnoverRatio24h >= 10
  ) {
    score -= 10;
    flags.push({
      id: 'depth-launch-churn',
      severity: 'warning',
      pillar: 'depth',
      title: 'Extreme Launch-Day Turnover Churn',
      detail: `Pool age ${liquidity.poolAgeHours.toFixed(1)}h with ${liquidity.turnoverRatio24h.toFixed(1)}× 24h volume/liquidity churn.`,
      metricValue: `${liquidity.turnoverRatio24h.toFixed(0)}×`,
    });
  }

  return Math.round(clamp(score, 0, 100));
}
