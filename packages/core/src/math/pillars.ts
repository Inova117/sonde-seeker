import type {
  ForensicsAnalysis,
  LiquidityMicrostructureAnalysis,
  OnChainPreflightResult,
  RiskFlag,
  RoundTripAnalysis,
  WashIndexAnalysis,
} from '../types.js';

export type HardCapCallback = (maxScore: number, reason: string) => void;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function scoreExecutionPillar(
  roundTrip: RoundTripAnalysis,
  flags: RiskFlag[],
  applyHardCap: HardCapCallback,
  preflight?: OnChainPreflightResult
): number {
  if (preflight?.executed && preflight.programError) {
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
  applyHardCap: HardCapCallback
): number {
  let score = 100;

  if (forensics.hasPermanentDelegate) {
    score -= 75;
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

  if (forensics.mintAuthorityActive === true) {
    score -= 32;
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
    flags.push({
      id: 'custody-freeze-active',
      severity: 'critical',
      pillar: 'custody',
      title: 'Freeze Authority Active',
      detail: 'Issuer can freeze individual holder token accounts on Solana.',
      metricValue: 'ACTIVE',
    });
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

  return Math.round(clamp(score, 0, 100));
}

export function scoreMicrostructurePillar(washIndex: WashIndexAnalysis, flags: RiskFlag[]): number {
  if (washIndex.classification === 'insufficient_data') {
    flags.push({
      id: 'micro-thin-tape',
      severity: 'warning',
      pillar: 'microstructure',
      title: 'Sparse Recent Trade Tape',
      detail: `Only ${washIndex.sampleSize} recent trades captured; insufficient tape depth to confirm organic flow.`,
    });
    return 52;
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
  flags: RiskFlag[]
): number {
  const liq = liquidity.totalLiquidityUsd;
  let score =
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
  }

  return Math.round(clamp(score, 0, 100));
}
