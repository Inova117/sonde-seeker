import type {
  CustodyProfile,
  ForensicsAnalysis,
  OnChainPreflightResult,
  RiskFlag,
  RoundTripAnalysis,
  WashIndexAnalysis,
} from '../types.js';

export type HardCapCallback = (maxScore: number, reason: string) => void;

export interface CustodyScoringContext {
  roundTrip?: RoundTripAnalysis;
  washIndex?: WashIndexAnalysis;
  preflight?: OnChainPreflightResult;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function hasInstitutionalJupiterExit(
  roundTrip: RoundTripAnalysis | undefined,
  maxLargeLossPct = 0.8
): boolean {
  if (!roundTrip?.available || roundTrip.isUnsellableTrap || roundTrip.hasAsymmetricExitTrap) {
    return false;
  }
  const largeProbe = roundTrip.points
    .filter((p) => p.sizeSol >= 5 && p.sellSuccess && p.roundTripLossPct !== null)
    .sort((a, b) => b.sizeSol - a.sizeSol)[0];

  if (largeProbe) {
    return (
      largeProbe.roundTripLossPct! < maxLargeLossPct &&
      (roundTrip.referenceLoss1SolPct === null || roundTrip.referenceLoss1SolPct < maxLargeLossPct)
    );
  }
  return roundTrip.referenceLoss1SolPct !== null && roundTrip.referenceLoss1SolPct < 0.5;
}

export function scoreExecutionPillar(
  roundTrip: RoundTripAnalysis,
  flags: RiskFlag[],
  applyHardCap: HardCapCallback,
  preflight?: OnChainPreflightResult
): number {
  if (preflight?.executed && preflight.isFullSwapSimulation !== false && preflight.programError) {
    applyHardCap(28, `Mainnet simulateTransaction reverted: ${preflight.programError}`);
    flags.push({
      id: 'exec-preflight-revert',
      severity: 'critical',
      pillar: 'execution',
      title: 'On-Chain Preflight Simulation Reverted',
      detail: `Solana Mainnet simulateTransaction failed with BPF error: ${preflight.programError}`,
      metricValue: 'REVERT',
    });
  }

  if (roundTrip.verdict === 'evidence_unavailable') {
    flags.push({
      id: 'exec-evidence-unavailable',
      severity: 'warning',
      pillar: 'execution',
      title: 'Exit Evidence Unavailable (Upstream Error)',
      detail:
        'Jupiter quote endpoint returned an upstream HTTP error/timeout; exitability is unverified (not classified as honeypot).',
      metricValue: 'UNVERIFIED',
    });
    return 50;
  }

  if (roundTrip.isUnsellableTrap) {
    applyHardCap(10, 'Unsellable exit trap detected in live Jupiter round-trip simulation.');
    flags.push({
      id: 'exec-unsellable',
      severity: 'critical',
      pillar: 'execution',
      title: 'Unsellable / Honeypot Execution Trap',
      detail: 'Buy leg quotes succeed on Jupiter, but immediate exit leg fails or loses >=85% of principal.',
      metricValue: 'EXIT BLOCKED',
    });
    return 0;
  }

  if (roundTrip.hasAsymmetricExitTrap) {
    applyHardCap(35, 'Severe asymmetric exit friction detected between buy and sell quotes.');
    flags.push({
      id: 'exec-asymmetric',
      severity: 'critical',
      pillar: 'execution',
      title: 'Asymmetric Sell Friction Detected',
      detail: 'Immediate round-trip exit loses significantly more than symmetrical AMM slippage and fees.',
      metricValue:
        roundTrip.referenceLoss1SolPct !== null
          ? `-${roundTrip.referenceLoss1SolPct.toFixed(2)}%`
          : undefined,
    });
    return 22;
  }

  if (!roundTrip.available || roundTrip.referenceLoss1SolPct === null) {
    flags.push({
      id: 'exec-unroutable',
      severity: 'warning',
      pillar: 'execution',
      title: 'No Verified Jupiter Round-Trip Route',
      detail: 'Unable to verify instant two-way Jupiter liquidity for this mint right now.',
    });
    return 45;
  }

  const loss = roundTrip.referenceLoss1SolPct;
  if (loss <= 0.8) {
    flags.push({
      id: 'exec-clean',
      severity: 'positive',
      pillar: 'execution',
      title: 'Institutional Two-Way Exit Depth',
      detail: `1 SOL round-trip exits with only ${loss.toFixed(2)}% total spread and impact.`,
      metricValue: `${loss.toFixed(2)}% RT`,
    });
    return 98;
  }
  if (loss <= 2.5) {
    flags.push({
      id: 'exec-good',
      severity: 'positive',
      pillar: 'execution',
      title: 'Clean Round-Trip Exit Verified',
      detail: `1 SOL buy-and-immediate-sell retains ${(100 - loss).toFixed(2)}% of SOL principal.`,
      metricValue: `${loss.toFixed(2)}% RT`,
    });
    return Math.round(95 - (loss - 0.8) * 11);
  }
  if (loss <= 6.0) {
    flags.push({
      id: 'exec-slippage',
      severity: 'warning',
      pillar: 'execution',
      title: 'Elevated Round-Trip Friction',
      detail: `A 1 SOL round-trip loses ${loss.toFixed(2)}% immediately to slippage/fees.`,
      metricValue: `${loss.toFixed(2)}% RT`,
    });
    return Math.round(76 - (loss - 2.5) * 9);
  }

  flags.push({
    id: 'exec-cliff',
    severity: 'critical',
    pillar: 'execution',
    title: 'Steep Liquidity Cliff on Exit',
    detail: `1 SOL round-trip loses ${loss.toFixed(2)}% immediately. Position sizing must stay strictly capped.`,
    metricValue: `${loss.toFixed(2)}% RT`,
  });
  return Math.round(clamp(44 - (loss - 6.0) * 2.8, 8, 44));
}

export function scoreCustodyPillar(
  forensics: ForensicsAnalysis,
  flags: RiskFlag[],
  applyHardCap: HardCapCallback,
  ctx: CustodyScoringContext = {}
): { score: number; custodyProfile: CustodyProfile } {
  let score = 100;
  let custodyProfile: CustodyProfile = 'immutable';

  if (forensics.hasPermanentDelegate) {
    score -= 75;
    custodyProfile = 'critical_trap';
    applyHardCap(15, 'Token-2022 Permanent Delegate extension allows issuer to seize/burn holder balances.');
    flags.push({
      id: 'custody-perm-delegate',
      severity: 'critical',
      pillar: 'custody',
      title: 'Token-2022 Permanent Delegate Active',
      detail: 'An external authority can transfer or burn tokens directly out of user wallets without consent.',
      metricValue: 'SEIZE RISK',
    });
  }

  if (forensics.isNonTransferable) {
    score -= 80;
    custodyProfile = 'critical_trap';
    applyHardCap(12, 'Token-2022 Non-Transferable (soulbound) extension prevents secondary market exit.');
    flags.push({
      id: 'custody-nontransferable',
      severity: 'critical',
      pillar: 'custody',
      title: 'Non-Transferable Token-2022 Mint',
      detail: 'Tokens cannot be transferred out of recipient accounts.',
      metricValue: 'LOCKED',
    });
  }

  if (forensics.defaultAccountStateFrozen) {
    score -= 55;
    custodyProfile = 'critical_trap';
    applyHardCap(25, 'Token-2022 Default Account State is Frozen.');
    flags.push({
      id: 'custody-default-frozen',
      severity: 'critical',
      pillar: 'custody',
      title: 'Token-2022 Default Frozen Accounts',
      detail: 'New token accounts initialize frozen until thawed by the freeze authority.',
      metricValue: 'FROZEN',
    });
  }

  if (forensics.hasHiddenTransferFee && forensics.transferFeeBps > 0) {
    const feePct = forensics.transferFeeBps / 100;
    score -= forensics.transferFeeBps >= 500 ? 45 : forensics.transferFeeBps >= 100 ? 22 : 10;
    if (custodyProfile === 'immutable') custodyProfile = 'elevated_risk';
    flags.push({
      id: 'custody-transfer-fee',
      severity: forensics.transferFeeBps >= 500 ? 'critical' : 'warning',
      pillar: 'custody',
      title: `Token-2022 Protocol Transfer Fee (${feePct.toFixed(2)}%)`,
      detail: `Every on-chain transfer deducts ${forensics.transferFeeBps} bps at the Solana token program level.`,
      metricValue: `${feePct.toFixed(2)}% FEE`,
    });
  }

  if (forensics.hasTransferHook) {
    score -= 22;
    if (custodyProfile === 'immutable') custodyProfile = 'elevated_risk';
    flags.push({
      id: 'custody-transfer-hook',
      severity: 'warning',
      pillar: 'custody',
      title: 'Token-2022 External TransferHook Program',
      detail: `Transfers invoke custom BPF hook ${forensics.transferHookProgramId ?? 'program'}, which can block or tax exits dynamically.`,
      metricValue: 'HOOK',
    });
  }

  if (forensics.hasMintCloseAuthority) {
    score -= 8;
    flags.push({
      id: 'custody-mint-close',
      severity: 'warning',
      pillar: 'custody',
      title: 'Token-2022 Mint Close Authority Set',
      detail: 'MintCloseAuthority extension is enabled in binary TLV.',
      metricValue: 'CLOSE AUTH',
    });
  }

  const hasDangerousT22 =
    forensics.hasPermanentDelegate ||
    forensics.isNonTransferable ||
    forensics.defaultAccountStateFrozen ||
    Boolean(forensics.hasTransferHook) ||
    (forensics.hasHiddenTransferFee && forensics.transferFeeBps > 0);

  const hasIssuerAuthority =
    forensics.mintAuthorityActive === true || forensics.freezeAuthorityActive === true;

  // Structural separation (zero hardcoded symbol whitelists):
  // Classic SPL with active mint/freeze + verified institutional two-way exit (<0.8% at 10 SOL)
  // + low wash score (<25) + clean BPF preflight => Centralized Issuer Control (informative warning),
  // rather than rugpull/honeypot collapse.
  const cleanTapeOrUnmeasured =
    !ctx.washIndex ||
    ctx.washIndex.classification === 'insufficient_data' ||
    ctx.washIndex.washScore < 25;
  const cleanPreflight = !(ctx.preflight?.executed && ctx.preflight.programError);
  const institutionalExit = hasInstitutionalJupiterExit(ctx.roundTrip, 0.8);

  const isCentralizedInstitutionalSpl =
    hasIssuerAuthority &&
    forensics.tokenStandard === 'spl-token' &&
    !hasDangerousT22 &&
    institutionalExit &&
    cleanTapeOrUnmeasured &&
    cleanPreflight;

  if (isCentralizedInstitutionalSpl) {
    const both = forensics.mintAuthorityActive === true && forensics.freezeAuthorityActive === true;
    score -= both ? 14 : 9;
    custodyProfile = 'centralized_issuer';
    flags.push({
      id: 'custody-centralized-issuer',
      severity: 'warning',
      pillar: 'custody',
      title: 'Centralized Issuer Control',
      detail:
        'Classic SPL mint retains active issuer authority (mint/freeze) while maintaining verified institutional exit depth (<0.8% RT) and clean BPF preflight — distinct from rugpull/honeypot risk.',
      metricValue: both
        ? 'MINT+FREEZE'
        : forensics.mintAuthorityActive
          ? 'MINT AUTH'
          : 'FREEZE AUTH',
    });
  } else {
    if (forensics.mintAuthorityActive === true) {
      score -= 32;
      if (custodyProfile === 'immutable') custodyProfile = 'elevated_risk';
      flags.push({
        id: 'custody-mint-active',
        severity: 'critical',
        pillar: 'custody',
        title: 'Mint Authority Not Revoked',
        detail: 'Issuer can mint unlimited additional supply and dilute holders at any slot.',
        metricValue: 'ACTIVE',
      });
    } else if (forensics.mintAuthorityActive === false && forensics.rpcVerified) {
      flags.push({
        id: 'custody-mint-revoked',
        severity: 'positive',
        pillar: 'custody',
        title: 'Fixed Supply Verified On-Chain',
        detail: 'Direct Solana Mainnet RPC confirms mint authority is null (revoked).',
        metricValue: 'REVOKED',
      });
    }

    if (forensics.freezeAuthorityActive === true) {
      score -= 28;
      if (custodyProfile === 'immutable') custodyProfile = 'elevated_risk';
      flags.push({
        id: 'custody-freeze-active',
        severity: 'critical',
        pillar: 'custody',
        title: 'Freeze Authority Active',
        detail: 'Issuer can freeze individual holder token accounts on Solana.',
        metricValue: 'ACTIVE',
      });
    }
  }

  if (forensics.top10HolderPct !== null) {
    if (forensics.top10HolderPct >= 75) {
      score -= 28;
      flags.push({
        id: 'custody-top10-extreme',
        severity: 'critical',
        pillar: 'custody',
        title: 'Extreme Top-10 Holder Concentration',
        detail: `Top 10 wallets control ${forensics.top10HolderPct.toFixed(1)}% of total token supply.`,
        metricValue: `${forensics.top10HolderPct.toFixed(1)}%`,
      });
    } else if (forensics.top10HolderPct >= 45) {
      score -= 14;
      flags.push({
        id: 'custody-top10-high',
        severity: 'warning',
        pillar: 'custody',
        title: 'Concentrated Top-10 Ownership',
        detail: `Top 10 wallets hold ${forensics.top10HolderPct.toFixed(1)}% of supply (includes LP vaults where applicable).`,
        metricValue: `${forensics.top10HolderPct.toFixed(1)}%`,
      });
    } else {
      flags.push({
        id: 'custody-top10-healthy',
        severity: 'positive',
        pillar: 'custody',
        title: 'Distributed Holder Base',
        detail: `Top 10 accounts hold ${forensics.top10HolderPct.toFixed(1)}% of supply.`,
        metricValue: `${forensics.top10HolderPct.toFixed(1)}%`,
      });
    }
  }

  if (forensics.sourceDiscrepancyDetected) {
    score -= 10;
    flags.push({
      id: 'custody-discrepancy',
      severity: 'warning',
      pillar: 'custody',
      title: 'RPC vs Indexer Authority Discrepancy',
      detail:
        forensics.discrepancyDetails ?? 'Solana RPC state differs from cached indexer authority flags.',
    });
  }

  return { score: Math.round(clamp(score, 0, 100)), custodyProfile };
}
