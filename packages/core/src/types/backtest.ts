import type { SurvivalVerdict } from './analysis.js';

export type ObservedHazardReason =
  | 'unsellable_no_route'
  | 'no_buy_or_sell_route_unpriced'
  | 'exit_cliff_1sol_ge_5pct'
  | 'exit_cliff_10sol_ge_20pct'
  | 'destructive_token2022_tlv'
  | 'executable_swap_bpf_revert';

export interface MainnetBacktestEntry {
  mint: string;
  symbol: string;
  name: string;
  group: 'A_bluechip' | 'B_longtail_risk';
  cohortQuadrant: 'safe_spl' | 'safe_token2022' | 'risky_spl' | 'risky_token2022' | 'unknown_upstream';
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
  buyPriceImpact1SolPct: number | null;
  referenceLoss1SolPct: number | null;
  referenceLoss10SolPct: number | null;
  isUnsellableTrap: boolean;
  roundTripErrorKind: 'none' | 'no_route' | 'upstream_error';
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  hasPermanentDelegate: boolean;
  hasTransferHook: boolean;
  isNonTransferable: boolean;
  defaultAccountStateFrozen: boolean;
  transferFeeBps: number;
  preflightExecuted: boolean;
  preflightMode: string;
  preflightIsFullSwapSim: boolean;
  preflightSimulationScope: 'executable_jupiter_swap' | 'account_load_probe_only' | 'unavailable';
  preflightUnitsConsumed: number | null;
  preflightProgramError: string | null;
  observedExecutionHazard: boolean | null;
  observedHazardReasons: ObservedHazardReason[];
  externalShieldCovered?: boolean;
  externalShieldWarnings?: string[];
  externalRugcheckCovered?: boolean;
  externalRugcheckScore?: number | null;
  externalRugcheckRisks?: string[];
  externalIndependentRiskLabel?: boolean | null;
  externalRiskSources?: string[];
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

export interface BaselineMetricRow {
  methodId:
    | 'sonde_multi_pillar'
    | 'token2022_only'
    | 'static_authority_only'
    | 'buy_quote_only'
    | 'dual_quote_only';
  methodName: string;
  ruleSummary: string;
  evaluatedCount: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  precisionPct: number;
  recallPct: number;
  f1Pct: number;
  specificityPct: number;
}

export interface ExternalGroundTruthSummary {
  sources: string[];
  labelDefinition: string;
  jupiterShieldCoveredCount: number;
  rugcheckCoveredCount: number;
  evaluatedCount: number;
  unknownExcludedCount: number;
  externalRiskPositiveCount: number;
  externalRiskNegativeCount: number;
  baselineComparison: BaselineMetricRow[];
}

export interface MainnetBacktestReport {
  generatedAt: string;
  attribution: 'Data by CoinGecko API';
  solanaSlotRange: { min: number | null; max: number | null };
  totalMintsEvaluated: number;
  outcomeMethodology: {
    labelType: 'observable_mainnet_execution_hazard';
    description: string;
    observedHazardCount: number;
    observedHealthyCount: number;
    excludedUpstreamErrorCount: number;
    safeToken2022Count: number;
    riskySplLegacyCount: number;
  };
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
  baselineComparison: BaselineMetricRow[];
  externalGroundTruth?: ExternalGroundTruthSummary;
  detectionRates: {
    token2022DetectedCount: number;
    tlvVerifiedCount: number;
    noExitOrUnsellableCount: number;
    elevatedWashBotCount: number;
    preflightSimulatedCount: number;
    executableSwapSimCount: number;
    accountLoadProbeOnlyCount: number;
    preflightUnavailableCount: number;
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
