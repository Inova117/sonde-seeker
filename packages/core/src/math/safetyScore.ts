import type {
  ForensicsAnalysis,
  LiquidityMicrostructureAnalysis,
  OnChainPreflightResult,
  RiskFlag,
  RoundTripAnalysis,
  SurvivalScoreResult,
  SurvivalVerdict,
  WashIndexAnalysis,
} from '../types.js';
import {
  scoreCustodyPillar,
  scoreDepthPillar,
  scoreExecutionPillar,
  scoreMicrostructurePillar,
} from './pillars.js';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface SurvivalScoreInputs {
  roundTrip: RoundTripAnalysis;
  forensics: ForensicsAnalysis;
  washIndex: WashIndexAnalysis;
  liquidity: LiquidityMicrostructureAnalysis;
  onChainPreflight?: OnChainPreflightResult;
}

/**
 * Transparent, auditable 0-100 SONDE Survival Index.
 * Weights: Execution Exitability (35%), Custody & Holders (25%),
 * Microstructure Authenticity (25%), Liquidity Depth (15%).
 * Applies hard circuit-breaker caps for honeypots, non-transferable mints,
 * Token-2022 permanent delegates, and reverting on-chain preflight simulations.
 */
export function computeSurvivalScore(input: SurvivalScoreInputs): SurvivalScoreResult {
  const flags: RiskFlag[] = [];
  let hardCap: { maxScore: number; reason: string } | null = null;

  const applyHardCap = (maxScore: number, reason: string) => {
    if (!hardCap || maxScore < hardCap.maxScore) {
      hardCap = { maxScore, reason };
    }
  };

  const execution = scoreExecutionPillar(
    input.roundTrip,
    flags,
    applyHardCap,
    input.onChainPreflight
  );
  const { score: custody, custodyProfile } = scoreCustodyPillar(
    input.forensics,
    flags,
    applyHardCap,
    {
      roundTrip: input.roundTrip,
      washIndex: input.washIndex,
      preflight: input.onChainPreflight,
    }
  );
  const microstructure = scoreMicrostructurePillar(input.washIndex, flags, input.roundTrip);
  const depth = scoreDepthPillar(input.liquidity, flags, input.roundTrip);

  const rawComposite = execution * 0.35 + custody * 0.25 + microstructure * 0.25 + depth * 0.15;
  let finalScore = Math.round(clamp(rawComposite, 0, 100));
  let hardCapApplied: string | null = null;

  if (hardCap) {
    const cap = hardCap as { maxScore: number; reason: string };
    if (finalScore > cap.maxScore) {
      finalScore = cap.maxScore;
      hardCapApplied = cap.reason;
    }
  }

  let verdict: SurvivalVerdict;
  if (finalScore >= 75) verdict = 'CLEAR';
  else if (finalScore >= 52) verdict = 'CAUTION';
  else if (finalScore >= 30) verdict = 'HAZARD';
  else verdict = 'CRITICAL';

  const severityOrder = { critical: 0, warning: 1, positive: 2 } as const;
  flags.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return {
    score: finalScore,
    verdict,
    hardCapApplied,
    custodyProfile,
    pillars: { execution, custody, microstructure, depth },
    flags,
  };
}
