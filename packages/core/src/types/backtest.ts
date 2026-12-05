import type { SurvivalVerdict } from './analysis.js';

export interface MainnetBacktestEntry {
  mint: string;
  symbol: string;
  name: string;
  group: 'A_bluechip' | 'B_longtail_risk';
  source: string;
  solanaSlot: number | null;
  tokenStandard: 'spl-token' | 'token-2022' | 'unknown';
  tlvVerified: boolean;
  token2022Extensions: string[];
  survivalScore: number;
  verdict: SurvivalVerdict;
  hardCapApplied: string | null;
  liquidityUsd: number;
  washScore: number;
  referenceLoss1SolPct: number | null;
  referenceLoss10SolPct: number | null;
  isUnsellableTrap: boolean;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  hasPermanentDelegate: boolean;
  hasTransferHook: boolean;
  transferFeeBps: number;
  preflightExecuted: boolean;
  preflightMode: string;
  preflightUnitsConsumed: number | null;
  preflightProgramError: string | null;
  topFlags: string[];
  durationMs: number;
}

export interface GroupDistributionStats {
  count: number;
  meanScore: number;
  medianScore: number;
  minScore: number;
  maxScore: number;
  p25Score: number;
  p75Score: number;
  median1SolLossPct: number | null;
  median10SolLossPct: number | null;
  clearCount: number;
  cautionCount: number;
  hazardCount: number;
  criticalCount: number;
}

export interface MainnetBacktestReport {
  generatedAt: string;
  attribution: 'Data by CoinGecko API';
  solanaSlotRange: { min: number | null; max: number | null };
  totalMintsEvaluated: number;
  groupA: GroupDistributionStats;
  groupB: GroupDistributionStats;
  medianSeparationPts: number;
  classificationMetrics: {
    thresholdScore: number;
    truePositives: number;
    falsePositives: number;
    trueNegatives: number;
    falseNegatives: number;
    precisionPct: number;
    recallPct: number;
    f1Pct: number;
  };
  detectionRates: {
    token2022DetectedCount: number;
    tlvVerifiedCount: number;
    noExitOrUnsellableCount: number;
    elevatedWashBotCount: number;
    preflightSimulatedCount: number;
    preflightRevertedCount: number;
    medianPreflightCu: number | null;
  };
  honestEdgeCases: Array<{
    mint: string;
    symbol: string;
    group: 'A_bluechip' | 'B_longtail_risk';
    survivalScore: number;
    verdict: SurvivalVerdict;
    explanation: string;
  }>;
  entries: MainnetBacktestEntry[];
}
