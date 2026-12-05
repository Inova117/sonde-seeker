import type {
  MriDriftSummary,
  MriSnapshotRecord,
  SentinelAnomalyAlert,
} from '../types.js';

export interface DriftThresholds {
  scoreDropWarn: number;
  scoreDropCritical: number;
  liquidityDrainWarnPct: number;
  liquidityDrainCriticalPct: number;
  washSpikeWarn: number;
  rtLossSpikeWarnPct: number;
}

export const DEFAULT_DRIFT_THRESHOLDS: DriftThresholds = {
  scoreDropWarn: 8,
  scoreDropCritical: 18,
  liquidityDrainWarnPct: 20,
  liquidityDrainCriticalPct: 45,
  washSpikeWarn: 18,
  rtLossSpikeWarnPct: 2.5,
};

/**
 * Computes real historical risk drift between two persisted MRI snapshots of the same Solana mint,
 * emitting structured anomaly alerts whenever custody, liquidity, wash entropy, or exit depth degrades.
 */
export function computeMriDrift(
  previous: MriSnapshotRecord,
  current: MriSnapshotRecord,
  thresholds: DriftThresholds = DEFAULT_DRIFT_THRESHOLDS
): MriDriftSummary {
  const scoreDelta = current.survivalScore - previous.survivalScore;

  let liquidityDeltaPct: number | null = null;
  if (previous.liquidityUsd > 0 && Number.isFinite(current.liquidityUsd)) {
    liquidityDeltaPct = Number(
      (((current.liquidityUsd - previous.liquidityUsd) / previous.liquidityUsd) * 100).toFixed(2)
    );
  }

  const washScoreDelta = current.washScore - previous.washScore;

  let rtLossDeltaPct: number | null = null;
  if (previous.referenceLoss1SolPct !== null && current.referenceLoss1SolPct !== null) {
    rtLossDeltaPct = Number(
      (current.referenceLoss1SolPct - previous.referenceLoss1SolPct).toFixed(3)
    );
  }

  const triggeredAlerts: SentinelAnomalyAlert[] = [];

  // 1. Survival Score Drop
  if (scoreDelta <= -thresholds.scoreDropWarn) {
    const severity = scoreDelta <= -thresholds.scoreDropCritical ? 'critical' : 'warning';
    triggeredAlerts.push({
      mint: current.mint,
      symbol: current.symbol,
      alertType: 'SCORE_DROP',
      severity,
      title: `Survival Score dropped ${Math.abs(scoreDelta)} pts`,
      detail: `${current.symbol} fell from ${previous.survivalScore}/100 (${previous.verdict}) to ${current.survivalScore}/100 (${current.verdict}).`,
      deltaValue: scoreDelta,
      createdAt: current.createdAt,
    });
  }

  // 2. Liquidity Drain
  if (liquidityDeltaPct !== null && liquidityDeltaPct <= -thresholds.liquidityDrainWarnPct) {
    const severity =
      liquidityDeltaPct <= -thresholds.liquidityDrainCriticalPct ? 'critical' : 'warning';
    triggeredAlerts.push({
      mint: current.mint,
      symbol: current.symbol,
      alertType: 'LIQUIDITY_DRAIN',
      severity,
      title: `Liquidity drained ${Math.abs(liquidityDeltaPct).toFixed(1)}%`,
      detail: `Pool reserves contracted from $${Math.round(previous.liquidityUsd).toLocaleString('en-US')} to $${Math.round(current.liquidityUsd).toLocaleString('en-US')}.`,
      deltaValue: liquidityDeltaPct,
      createdAt: current.createdAt,
    });
  }

  // 3. Wash-Bot Index Spike
  if (washScoreDelta >= thresholds.washSpikeWarn && current.washScore >= 40) {
    triggeredAlerts.push({
      mint: current.mint,
      symbol: current.symbol,
      alertType: 'WASH_SPIKE',
      severity: current.washScore >= 68 ? 'critical' : 'warning',
      title: `Wash-Bot Index spiked +${washScoreDelta} pts`,
      detail: `WBI rose from ${previous.washScore} to ${current.washScore}/100 on live trade tape.`,
      deltaValue: washScoreDelta,
      createdAt: current.createdAt,
    });
  }

  // 4. Exit Friction Spike
  if (rtLossDeltaPct !== null && rtLossDeltaPct >= thresholds.rtLossSpikeWarnPct) {
    triggeredAlerts.push({
      mint: current.mint,
      symbol: current.symbol,
      alertType: 'EXIT_FRICTION_SPIKE',
      severity: (current.referenceLoss1SolPct ?? 0) >= 8 ? 'critical' : 'warning',
      title: `1 SOL Exit Loss widened +${rtLossDeltaPct.toFixed(2)}%`,
      detail: `Empirical round-trip exit friction worsened from ${previous.referenceLoss1SolPct?.toFixed(2)}% to ${current.referenceLoss1SolPct?.toFixed(2)}%.`,
      deltaValue: rtLossDeltaPct,
      createdAt: current.createdAt,
    });
  }

  // 5. On-Chain Authority / Permanent Delegate Regression
  const authRegressed =
    (previous.mintAuthorityActive === false && current.mintAuthorityActive === true) ||
    (previous.freezeAuthorityActive === false && current.freezeAuthorityActive === true) ||
    (!previous.hasPermanentDelegate && current.hasPermanentDelegate);

  if (authRegressed) {
    triggeredAlerts.push({
      mint: current.mint,
      symbol: current.symbol,
      alertType: 'AUTHORITY_CHANGE',
      severity: 'critical',
      title: 'On-Chain Custody Authority Changed',
      detail: `Solana RPC detected a newly active mint/freeze authority or Token-2022 permanent delegate on ${current.symbol}.`,
      deltaValue: 1,
      createdAt: current.createdAt,
    });
  }

  return {
    previousScannedAt: previous.createdAt,
    scoreDelta,
    liquidityDeltaPct,
    washScoreDelta,
    rtLossDeltaPct,
    triggeredAlerts,
  };
}
