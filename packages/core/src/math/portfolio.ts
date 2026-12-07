import type {
  DataSourceTier,
  WalletPortfolioMriReport,
  WalletPositionMri,
} from '../types.js';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface PortfolioAggregationInput {
  address: string;
  generatedAt: string;
  dataTier: DataSourceTier;
  solanaSlot: number | null;
  solPriceUsd: number;
  nativeSolBalance: number;
  totalSplAccountCount: number;
  positions: WalletPositionMri[];
}

/**
 * Classifies a single Solana wallet position based on real exitability,
 * Token-2022 dangerous extensions, and on-chain authorities.
 */
export function classifyWalletPositionRisk(params: {
  paperValueUsd: number | null;
  realExitValueUsd: number | null;
  sellable: boolean;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  hasPermanentDelegate: boolean;
  isNonTransferable: boolean;
  transferFeeBps: number;
}): {
  exitHaircutPct: number | null;
  riskLevel: WalletPositionMri['riskLevel'];
  riskReasons: string[];
} {
  const reasons: string[] = [];
  let exitHaircutPct: number | null = null;

  if (params.paperValueUsd !== null && params.paperValueUsd > 0 && params.realExitValueUsd !== null) {
    const raw = (1 - params.realExitValueUsd / params.paperValueUsd) * 100;
    exitHaircutPct = Number(clamp(raw, 0, 100).toFixed(2));
  }

  let level: WalletPositionMri['riskLevel'] = 'clean';
  const elevate = (next: WalletPositionMri['riskLevel']) => {
    const rank = { clean: 0, caution: 1, illiquid: 2, hazard: 3, toxic: 4 };
    if (rank[next] > rank[level]) level = next;
  };

  if (params.hasPermanentDelegate) {
    elevate('toxic');
    reasons.push('Token-2022 Permanent Delegate (seizure risk)');
  }
  if (params.isNonTransferable) {
    elevate('toxic');
    reasons.push('Token-2022 Non-Transferable (locked)');
  }
  if (!params.sellable) {
    if (params.paperValueUsd !== null && params.paperValueUsd >= 1) {
      elevate('toxic');
      reasons.push('No live Jupiter exit route to SOL (unsellable)');
    } else {
      elevate('illiquid');
      reasons.push('No Jupiter exit route (illiquid)');
    }
  }
  if (exitHaircutPct !== null && exitHaircutPct >= 35) {
    elevate('toxic');
    reasons.push(`Extreme exit haircut (-${exitHaircutPct.toFixed(1)}%)`);
  } else if (exitHaircutPct !== null && exitHaircutPct >= 10) {
    elevate('hazard');
    reasons.push(`Steep exit slippage (-${exitHaircutPct.toFixed(1)}%)`);
  } else if (exitHaircutPct !== null && exitHaircutPct >= 3) {
    elevate('caution');
    reasons.push(`Moderate exit friction (-${exitHaircutPct.toFixed(1)}%)`);
  }

  if (params.transferFeeBps >= 500) {
    elevate('hazard');
    reasons.push(`High Token-2022 transfer fee (${(params.transferFeeBps / 100).toFixed(2)}%)`);
  } else if (params.transferFeeBps > 0) {
    elevate('caution');
    reasons.push(`Token-2022 transfer fee (${(params.transferFeeBps / 100).toFixed(2)}%)`);
  }

  if (params.mintAuthorityActive === true) {
    elevate('hazard');
    reasons.push('Mint authority active');
  }
  if (params.freezeAuthorityActive === true) {
    elevate('hazard');
    reasons.push('Freeze authority active');
  }

  return { exitHaircutPct, riskLevel: level, riskReasons: reasons };
}

/**
 * Aggregates native SOL + inspected SPL / Token-2022 holdings into a full
 * Paper Value vs Real Liquid Exit Value Portfolio MRI report.
 */
export function aggregateWalletPortfolioMri(
  input: PortfolioAggregationInput
): WalletPortfolioMriReport {
  const nativeSolValueUsd = Number((input.nativeSolBalance * input.solPriceUsd).toFixed(2));

  let tokenPaperSum = 0;
  let tokenExitSum = 0;
  let trappedToxicValueUsd = 0;
  let toxicPositionsCount = 0;
  let hazardPositionsCount = 0;
  let unpricedCount = 0;

  for (const pos of input.positions) {
    const isUnpriced = pos.paperValueUsd === null || (pos.priceUsd === null && pos.paperValueUsd <= 0);
    if (isUnpriced) {
      unpricedCount += 1;
    }

    const paper =
      !isUnpriced && pos.paperValueUsd !== null && Number.isFinite(pos.paperValueUsd) && pos.paperValueUsd > 0
        ? pos.paperValueUsd
        : 0;
    const exit =
      !isUnpriced &&
      pos.sellable &&
      pos.realExitValueUsd !== null &&
      Number.isFinite(pos.realExitValueUsd)
        ? Math.max(0, pos.realExitValueUsd)
        : 0;

    tokenPaperSum += paper;
    tokenExitSum += exit;

    if (pos.riskLevel === 'toxic') {
      toxicPositionsCount += 1;
      trappedToxicValueUsd += Math.max(0, paper - exit);
    } else if (pos.riskLevel === 'hazard') {
      hazardPositionsCount += 1;
    }
  }

  const totalPaperValueUsd = Number((nativeSolValueUsd + tokenPaperSum).toFixed(2));
  const totalRealExitValueUsd = Number((nativeSolValueUsd + tokenExitSum).toFixed(2));
  const hiddenExitHaircutUsd = Number(Math.max(0, totalPaperValueUsd - totalRealExitValueUsd).toFixed(2));
  const portfolioHaircutPct =
    totalPaperValueUsd > 0
      ? Number(clamp((hiddenExitHaircutUsd / totalPaperValueUsd) * 100, 0, 100).toFixed(2))
      : 0;

  // Portfolio health score (0..100): penalizes exit haircut + toxic/hazard exposure
  let health = 100 - portfolioHaircutPct * 1.4 - toxicPositionsCount * 14 - hazardPositionsCount * 6;
  if (totalPaperValueUsd === 0 && input.positions.length === 0) {
    health = 100;
  }
  const portfolioHealthScore = Math.round(clamp(health, 0, 100));

  const sortedPositions = [...input.positions].sort(
    (a, b) => (b.paperValueUsd ?? -1) - (a.paperValueUsd ?? -1)
  );

  return {
    address: input.address,
    generatedAt: input.generatedAt,
    attribution: 'Data by CoinGecko API',
    dataTier: input.dataTier,
    solanaSlot: input.solanaSlot,
    solPriceUsd: input.solPriceUsd,
    nativeSolBalance: Number(input.nativeSolBalance.toFixed(6)),
    nativeSolValueUsd,
    totalSplAccountCount: input.totalSplAccountCount,
    inspectedPositionCount: sortedPositions.length,
    totalTokenAccounts: input.totalSplAccountCount,
    scannedCount: sortedPositions.length,
    unpricedCount,
    totalPaperValueUsd,
    totalRealExitValueUsd,
    hiddenExitHaircutUsd,
    portfolioHaircutPct,
    trappedToxicValueUsd: Number(trappedToxicValueUsd.toFixed(2)),
    toxicPositionsCount,
    hazardPositionsCount,
    portfolioHealthScore,
    positions: sortedPositions,
  };
}
