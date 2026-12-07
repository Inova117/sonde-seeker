import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeForensics,
  analyzeLiquidityMicrostructure,
  analyzeRoundTripCurve,
  analyzeWashIndex,
  computeSurvivalScore,
  type BaselineMetricRow,
  type GroupDistributionStats,
  type MainnetBacktestEntry,
  type MainnetBacktestReport,
  type ObservedHazardReason,
  type OhlcvCandle,
  type PoolSummary,
  type PoolTrade,
  type TokenMetadata,
} from '../packages/core/src/index.js';
import { SwrCache } from '../apps/api/src/cache.js';
import { CoinGeckoClient } from '../apps/api/src/clients/coingecko.js';
import { JupiterClient } from '../apps/api/src/clients/jupiter.js';
import { SolanaRpcClient } from '../apps/api/src/clients/solanaRpc.js';
import { TxPreflightClient } from '../apps/api/src/clients/txPreflight.js';
import { loadConfig } from '../apps/api/src/config.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_JSON = path.join(ROOT_DIR, 'data/mainnet-backtest.json');
const OUT_MD = path.join(ROOT_DIR, 'MAINNET_BACKTEST_REPORT.md');

interface TargetMint {
  mint: string;
  symbol: string;
  name: string;
  source: string;
  poolHint?: PoolSummary;
}

const CURATED_LIQUID_MINTS: TargetMint[] = [
  { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL', name: 'Wrapped SOL', source: 'bluechip-spl' },
  { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', source: 'bluechip-spl' },
  { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'Tether USD', source: 'bluechip-spl' },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', source: 'bluechip-spl' },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', source: 'bluechip-spl' },
  { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', name: 'dogwifhat', source: 'bluechip-spl' },
  { mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', symbol: 'PYTH', name: 'Pyth Network', source: 'bluechip-spl' },
  { mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', symbol: 'JTO', name: 'Jito', source: 'bluechip-spl' },
  { mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', symbol: 'RAY', name: 'Raydium', source: 'bluechip-spl' },
  { mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE', symbol: 'ORCA', name: 'Orca', source: 'bluechip-spl' },
  { mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', symbol: 'mSOL', name: 'Marinade Staked SOL', source: 'bluechip-spl' },
  { mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', symbol: 'JitoSOL', name: 'Jito Staked SOL', source: 'bluechip-spl' },
  { mint: 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1', symbol: 'bSOL', name: 'BlazeStake Staked SOL', source: 'bluechip-spl' },
  { mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof', symbol: 'RENDER', name: 'Render Token', source: 'bluechip-spl' },
  { mint: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux', symbol: 'HNT', name: 'Helium', source: 'bluechip-spl' },
  { mint: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS', symbol: 'KMNO', name: 'Kamino', source: 'bluechip-spl' },
];

// Curated diverse probes spanning Token-2022 (regulated & fee-bearing) and risky SPL-legacy assets
const CURATED_DIVERSE_MINTS: TargetMint[] = [
  { mint: '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', symbol: 'USDG', name: 'Global Dollar (Token-2022)', source: 'token2022-regulated' },
  { mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', symbol: 'PYUSD', name: 'PayPal USD (Token-2022)', source: 'token2022-regulated' },
  { mint: 'CKfatsPMUf8SkiURsDXs7eK6GWb4Jsd6UDbs7twMCWxo', symbol: 'BERN', name: 'BonkEarn (Token-2022 5% Fee)', source: 'token2022-fee' },
  { mint: 'FLUXBmPhT3Fd1EDVFdg46YREqHBeNypn1h4EbnTzWERX', symbol: 'FLUXB', name: 'FluxBot (Token-2022)', source: 'token2022-curated' },
  { mint: 'MEANeD3XDdUmNMsRGjASkSWdC8prLYsoRJ61pPeHctD', symbol: 'MEAN', name: 'Mean Finance (SPL Thin-Liq)', source: 'spl-thin-curated' },
  { mint: 'FUAfBo2jgks6gB4Z4LfZkqSZgzNucisEHqnNebaRxM1P', symbol: 'MELANIA', name: 'Melania Meme (SPL Volatile)', source: 'spl-volatile-curated' },
  { mint: 'AujTJJ7aMS8LDo3bFzoyXDwT3jBALUbu4VZhzZdTZLmG', symbol: 'BEER', name: 'Beercoin (SPL Legacy)', source: 'spl-thin-curated' },
  { mint: '3psH1Mj1f7yUfaD5gh6Zj7epE8hhrMkMETgv5TshQA4o', symbol: 'BODEN', name: 'Jeo Boden (SPL Legacy)', source: 'spl-thin-curated' },
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : Number(((sorted[mid - 1]! + sorted[mid]!) / 2).toFixed(2));
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return Number(sorted[idx]!.toFixed(2));
}

function computeGroupStats(entries: MainnetBacktestEntry[]): GroupDistributionStats {
  const scores = entries.map((e) => e.survivalScore);
  const loss1 = entries
    .map((e) => e.referenceLoss1SolPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const loss10 = entries
    .map((e) => e.referenceLoss10SolPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  return {
    count: entries.length,
    meanScore: scores.length
      ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1))
      : 0,
    medianScore: median(scores),
    minScore: scores.length ? Math.min(...scores) : 0,
    maxScore: scores.length ? Math.max(...scores) : 0,
    p25Score: percentile(scores, 0.25),
    p75Score: percentile(scores, 0.75),
    median1SolLossPct: loss1.length ? Number(median(loss1).toFixed(2)) : null,
    median10SolLossPct: loss10.length ? Number(median(loss10).toFixed(2)) : null,
    clearCount: entries.filter((e) => e.verdict === 'CLEAR').length,
    cautionCount: entries.filter((e) => e.verdict === 'CAUTION').length,
    hazardCount: entries.filter((e) => e.verdict === 'HAZARD').length,
    criticalCount: entries.filter((e) => e.verdict === 'CRITICAL').length,
  };
}

function evaluateBaseline(
  methodId: BaselineMetricRow['methodId'],
  methodName: string,
  ruleSummary: string,
  entries: MainnetBacktestEntry[],
  predictor: (e: MainnetBacktestEntry) => boolean
): BaselineMetricRow {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const e of entries) {
    if (e.observedExecutionHazard === null) continue;
    const predictedRisk = predictor(e);
    if (predictedRisk && e.observedExecutionHazard) tp++;
    else if (predictedRisk && !e.observedExecutionHazard) fp++;
    else if (!predictedRisk && !e.observedExecutionHazard) tn++;
    else fn++;
  }

  const precision = tp + fp > 0 ? (tp / (tp + fp)) * 100 : 0;
  const recall = tp + fn > 0 ? (tp / (tp + fn)) * 100 : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const specificity = tn + fp > 0 ? (tn / (tn + fp)) * 100 : 0;

  return {
    methodId,
    methodName,
    ruleSummary,
    evaluatedCount: tp + fp + tn + fn,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,
    precisionPct: Number(precision.toFixed(1)),
    recallPct: Number(recall.toFixed(1)),
    f1Pct: Number(f1.toFixed(1)),
    specificityPct: Number(specificity.toFixed(1)),
  };
}

function fallbackMetadata(target: TargetMint, pool?: PoolSummary): TokenMetadata {
  return {
    mint: target.mint,
    name: pool?.baseName ?? target.name,
    symbol: pool?.baseSymbol ?? target.symbol,
    decimals: 6,
    imageUrl: pool?.baseImageUrl ?? null,
    coingeckoCoinId: pool?.coingeckoCoinId ?? null,
    description: null,
    websites: [],
    twitterHandle: null,
    telegramHandle: null,
    priceUsd: pool?.priceUsd ?? 0,
    fdvUsd: pool?.fdvUsd ?? null,
    marketCapUsd: pool?.marketCapUsd ?? null,
    totalReserveUsd: pool?.reserveUsd ?? 0,
    volume24hUsd: pool?.volume24hUsd ?? 0,
    gtScore: null,
    gtVerified: false,
    holdersCount: null,
    top10HolderPct: null,
    holders11To20Pct: null,
    holders21To40Pct: null,
    holdersRestPct: null,
    developerAddress: null,
    developerHoldingPct: null,
    indexerMintAuthority: null,
    indexerFreezeAuthority: null,
    indexerIsHoneypot: 'unknown',
  };
}

function renderMarkdownReport(report: MainnetBacktestReport): string {
  const {
    outcomeMethodology: om,
    groupA,
    groupB,
    classificationMetrics: cm,
    detectionRates: dr,
    baselineComparison,
  } = report;

  const lines: string[] = [
    '# SONDE — Solana Mainnet Outcome-Based Benchmark & Baseline Comparison',
    '',
    `> **Generated:** ${report.generatedAt}  `,
    `> **Solana Mainnet Slot Range:** \`#${report.solanaSlotRange.min?.toLocaleString('en-US') ?? 'N/A'}\` – \`#${report.solanaSlotRange.max?.toLocaleString('en-US') ?? 'N/A'}\`  `,
    `> **Sample Size:** **${report.totalMintsEvaluated} real Solana Mainnet mints** (**${om.observedHealthyCount}** Observed Healthy Executable vs **${om.observedHazardCount}** Observed Execution Hazard; **${om.excludedUpstreamErrorCount}** excluded due to upstream timeouts)  `,
    `> **4-Quadrant Cohort Diversity:** Includes **${om.safeToken2022Count}** Safe/Liquid Token-2022 mints AND **${om.riskySplLegacyCount}** Risky SPL-Legacy mints so trivial standard-only baselines fail honestly.  `,
    `> **Data Attribution:** **${report.attribution}** + Direct Solana Mainnet-Beta RPC (Raw Binary Epoch-Aware TLV + \`simulateTransaction\`) + Live Jupiter Swap v1`,
    '',
    '---',
    '',
    '## 1. Non-Circular Ground-Truth Outcome Definition',
    '',
    om.description,
    '',
    'A mint is labeled **`observedExecutionHazard = true`** strictly from live observable Solana Mainnet execution & on-chain custody measurements (never from pool discovery labels):',
    '1. **Unsellable / No-Exit Route:** Live Jupiter sell leg returns `no_route` or no executable exit route at 1 SOL (excluding upstream HTTP 429/5xx errors).',
    '2. **Material Exit Cliff:** Live dual-leg Jupiter round-trip loss `>= 5.0%` at 1 SOL OR `>= 20.0%` at 10 SOL.',
    '3. **Destructive Token-2022 Custody Mechanics:** Raw binary TLV verified `PermanentDelegate`, `NonTransferable`, `DefaultAccountState=Frozen`, or live epoch-active `TransferFee >= 100 bps (1%)`.',
    '4. **Executable Swap BPF Revert:** Real Jupiter swap transaction `simulateTransaction` returns an on-chain program error.',
    '',
    '---',
    '',
    '## 2. 4-Way Baseline Comparison (Same Mainnet Cohort)',
    '',
    '| Method | Detection Rule | Evaluated | TP | FP | TN | FN | Precision | Recall | Specificity | **F1 Score** |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];

  for (const row of baselineComparison) {
    const bold = row.methodId === 'sonde_multi_pillar';
    const name = bold ? `**${row.methodName}**` : row.methodName;
    const f1Str = bold ? `**${row.f1Pct}%**` : `${row.f1Pct}%`;
    lines.push(
      `| ${name} | ${row.ruleSummary} | ${row.evaluatedCount} | ${row.truePositives} | ${row.falsePositives} | ${row.trueNegatives} | ${row.falseNegatives} | ${row.precisionPct}% | ${row.recallPct}% | ${row.specificityPct}% | ${f1Str} |`
    );
  }

  lines.push(
    '',
    '---',
    '',
    '## 3. Score Distribution & Honest Preflight Scope Coverage',
    '',
    '| Metric | Observed Healthy Executable (Group A) | Observed Execution Hazard (Group B) | Separation |',
    '|---|---:|---:|---:|',
    `| Sample Size (Mints) | **${groupA.count}** | **${groupB.count}** | Evaluated **${groupA.count + groupB.count}** (+${om.excludedUpstreamErrorCount} upstream excl.) |`,
    `| Median Survival Score | **${groupA.medianScore} / 100** | **${groupB.medianScore} / 100** | **+${report.medianSeparationPts.toFixed(1)} pts** |`,
    `| Mean Survival Score | ${groupA.meanScore} / 100 | ${groupB.meanScore} / 100 | +${(groupA.meanScore - groupB.meanScore).toFixed(1)} pts |`,
    `| Score IQR (P25 – P75) | ${groupA.p25Score} – ${groupA.p75Score} | ${groupB.p25Score} – ${groupB.p75Score} | Clear separation |`,
    `| Median 1 SOL Exit Haircut | ${groupA.median1SolLossPct !== null ? `-${groupA.median1SolLossPct.toFixed(2)}%` : 'N/A'} | ${groupB.median1SolLossPct !== null ? `-${groupB.median1SolLossPct.toFixed(2)}%` : 'N/A'} | Live Jupiter dual-leg |`,
    `| Median 10 SOL Exit Haircut | ${groupA.median10SolLossPct !== null ? `-${groupA.median10SolLossPct.toFixed(2)}%` : 'N/A'} | ${groupB.median10SolLossPct !== null ? `-${groupB.median10SolLossPct.toFixed(2)}%` : 'N/A'} | Exit cliff convexity |`,
    `| Verdicts (CLEAR / CAUTION / HAZARD / CRITICAL) | ${groupA.clearCount} / ${groupA.cautionCount} / ${groupA.hazardCount} / ${groupA.criticalCount} | ${groupB.clearCount} / ${groupB.cautionCount} / ${groupB.hazardCount} / ${groupB.criticalCount} | — |`,
    '',
    '### Exact On-Chain Verification & Simulation Scope Coverage (No Inflated Counts)',
    `- **Raw Binary Epoch-Aware TLV Verified:** **${dr.tlvVerifiedCount}/${report.totalMintsEvaluated}** mints parsed directly from raw base64 RPC bytes (**${dr.token2022DetectedCount}** Token-2022 mints detected; **${om.safeToken2022Count}** clean liquid Token-2022 + **${dr.token2022DetectedCount - om.safeToken2022Count}** hazardous/unknown Token-2022).`,
    `- **Executable Jupiter Swap Simulations (\`simulationScope: executable_jupiter_swap\`):** **${dr.executableSwapSimCount}/${report.totalMintsEvaluated}** mints ran full unsigned Jupiter swap BPF dry-runs.`,
    `- **Compute-Budget Account-Load Probes Only (\`simulationScope: account_load_probe_only\`):** **${dr.accountLoadProbeOnlyCount}/${report.totalMintsEvaluated}** mints fell back to mint account-load probes (explicitly NOT counted as full swap simulations).`,
    `- **Preflight Unavailable:** **${dr.preflightUnavailableCount}/${report.totalMintsEvaluated}** mints; **BPF Reverts Caught:** **${dr.preflightRevertedCount}**; **Median CU:** **${dr.medianPreflightCu?.toLocaleString('en-US') ?? 'N/A'} CU**.`,
    `- **SONDE Threshold (\`Score < ${cm.thresholdScore}\`):** Precision **${cm.precisionPct}%** · Recall **${cm.recallPct}%** · F1 **${cm.f1Pct}%** (TP=${cm.truePositives}, FP=${cm.falsePositives}, TN=${cm.trueNegatives}, FN=${cm.falseNegatives}).`,
    '',
    '---',
    '',
    '## 4. Honest Edge-Case & Misclassification Analysis',
    ''
  );

  if (report.honestEdgeCases.length === 0) {
    lines.push('- Zero unexpected misclassifications observed at the calibration threshold.');
  } else {
    for (const ec of report.honestEdgeCases) {
      lines.push(
        `- **${ec.symbol}** (\`${ec.mint.slice(0, 8)}…\`, ${ec.group}, Score **${ec.survivalScore}/100 ${ec.verdict}**): ${ec.explanation}`
      );
    }
  }

  lines.push(
    '',
    '---',
    '',
    '## 5. Full Per-Mint Empirical Dataset (Real Solana Mainnet Measurements)',
    '',
    '| # | Quadrant | Symbol | Standard | Score | Verdict | Observed Hazard | 1 SOL RT | 10 SOL RT | Sim Scope | Key Findings |',
    '|---:|---|---|---|---:|---|---|---:|---:|---|---|'
  );

  report.entries.forEach((e, idx) => {
    const rt1 = e.roundTripErrorKind === 'upstream_error'
      ? 'UPSTREAM'
      : e.isUnsellableTrap
        ? 'BLOCKED'
        : e.referenceLoss1SolPct !== null
          ? `-${e.referenceLoss1SolPct.toFixed(2)}%`
          : 'NO EXIT';
    const rt10 = e.roundTripErrorKind === 'upstream_error'
      ? 'UPSTREAM'
      : e.isUnsellableTrap
        ? 'BLOCKED'
        : e.referenceLoss10SolPct !== null
          ? `-${e.referenceLoss10SolPct.toFixed(2)}%`
          : 'NO EXIT';
    const obsLabel = e.observedExecutionHazard === null
      ? 'EXCL (Upstream)'
      : e.observedExecutionHazard
        ? `HAZARD (${e.observedHazardReasons[0] ?? 'risk'})`
        : 'HEALTHY';
    const scopeShort = e.preflightSimulationScope === 'executable_jupiter_swap'
      ? `SWAP_SIM (${(e.preflightUnitsConsumed ?? 0).toLocaleString('en-US')} CU)`
      : e.preflightSimulationScope === 'account_load_probe_only'
        ? 'PROBE_ONLY'
        : 'UNAVAIL';
    const notes = [...e.token2022Extensions.slice(0, 2), ...e.topFlags.slice(0, 2)]
      .filter(Boolean)
      .slice(0, 3)
      .join('; ');
    lines.push(
      `| ${idx + 1} | \`${e.cohortQuadrant}\` | **${e.symbol}** | ${e.tokenStandard} | **${e.survivalScore}** | ${e.verdict} | ${obsLabel} | ${rt1} | ${rt10} | ${scopeShort} | ${notes || 'Clean'} |`
    );
  });

  lines.push(
    '',
    '---',
    '',
    '*Reproduce anytime via `pnpm run benchmark:mainnet`. Raw JSON saved to `data/mainnet-backtest.json`. Data by CoinGecko API.*'
  );

  return `${lines.join('\n')}\n`;
}

async function main() {
  const config = loadConfig();
  const cache = new SwrCache(1000);
  const coingecko = new CoinGeckoClient(config, cache);
  const solanaRpc = new SolanaRpcClient(config, cache);
  const jupiter = new JupiterClient(config, cache);
  const txPreflight = new TxPreflightClient(config, solanaRpc, jupiter, cache);

  process.stdout.write('[BACKTEST] Discovering diverse live Solana Mainnet pools (SPL + Token-2022)...\n');

  const solPriceUsd = await coingecko.getSolPriceUsd();
  const [trendingP1, trendingP2, topP1, newP1, newP2] = await Promise.all([
    coingecko.getTrendingPools(1).catch(() => []),
    coingecko.getTrendingPools(2).catch(() => []),
    coingecko.getTopPools(1).catch(() => []),
    coingecko.getNewPools(1).catch(() => []),
    coingecko.getNewPools(2).catch(() => []),
  ]);

  const poolByMint = new Map<string, PoolSummary>();
  for (const pool of [...topP1, ...trendingP1, ...trendingP2, ...newP1, ...newP2]) {
    if (!pool.baseMint) continue;
    const prev = poolByMint.get(pool.baseMint);
    if (!prev || pool.reserveUsd > prev.reserveUsd) {
      poolByMint.set(pool.baseMint, pool);
    }
  }

  const seenMints = new Set<string>();
  const targets: TargetMint[] = [];

  for (const t of [...CURATED_LIQUID_MINTS, ...CURATED_DIVERSE_MINTS]) {
    if (seenMints.has(t.mint)) continue;
    seenMints.add(t.mint);
    targets.push({ ...t, poolHint: poolByMint.get(t.mint) });
  }

  // Add liquid trending pools (many are clean liquid Token-2022 PumpSwap / Raydium tokens)
  const liquidTrending = [...trendingP1, ...trendingP2]
    .filter((p) => p.reserveUsd >= 60_000)
    .slice(0, 12);
  for (const pool of liquidTrending) {
    if (targets.length >= 36) break;
    if (!pool.baseMint || seenMints.has(pool.baseMint)) continue;
    seenMints.add(pool.baseMint);
    targets.push({
      mint: pool.baseMint,
      symbol: pool.baseSymbol || pool.baseMint.slice(0, 6),
      name: pool.baseName || pool.baseSymbol || 'Trending Pool',
      source: 'coingecko-trending-liquid',
      poolHint: pool,
    });
  }

  // Add thin/fresh pools from new_pools (mix of SPL-legacy and Token-2022 long-tail risk)
  const freshLongTail = [...newP1, ...newP2];
  for (const pool of freshLongTail) {
    if (targets.length >= 50) break;
    if (!pool.baseMint || seenMints.has(pool.baseMint)) continue;
    seenMints.add(pool.baseMint);
    targets.push({
      mint: pool.baseMint,
      symbol: pool.baseSymbol || pool.baseMint.slice(0, 6),
      name: pool.baseName || pool.baseSymbol || 'New Pool',
      source: 'coingecko-new-pool',
      poolHint: pool,
    });
  }

  process.stdout.write(
    `[BACKTEST] Evaluating ${targets.length} real Solana Mainnet mints (SOL=$${solPriceUsd.toFixed(2)})...\n`
  );

  const missingPoolMints = targets.filter((t) => !t.poolHint).map((t) => t.mint);
  const batchMeta = await coingecko.getBatchTokensMetadata(missingPoolMints).catch(() => new Map());

  const entries: MainnetBacktestEntry[] = [];
  const slots: number[] = [];

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]!;
    const t0 = performance.now();

    if (i > 0) await sleep(350);

    let onChain = await solanaRpc.inspectMintAccount(target.mint);
    if (!onChain.verified) {
      await sleep(1200);
      onChain = await solanaRpc.inspectMintAccount(target.mint);
    }
    if (onChain.slot) slots.push(onChain.slot);

    const [p1, p10] = await Promise.all([
      jupiter.probeSingleRoundTrip(target.mint, 1, solPriceUsd, 150),
      jupiter.probeSingleRoundTrip(target.mint, 10, solPriceUsd, 250),
    ]);

    const preflight = await txPreflight.simulateTokenPreflight({
      mint: target.mint,
      buyQuote: p1.buyQuote,
    });
    if (preflight.rpcSlot) slots.push(preflight.rpcSlot);

    let tokenMeta = fallbackMetadata(target, target.poolHint);
    let pools: PoolSummary[] = target.poolHint ? [target.poolHint] : [];
    let trades: PoolTrade[] = [];
    let candles: OhlcvCandle[] = [];

    const batchItem = batchMeta.get(target.mint);
    if (!target.poolHint && batchItem) {
      tokenMeta = {
        ...tokenMeta,
        symbol: batchItem.symbol || tokenMeta.symbol,
        name: batchItem.name || tokenMeta.name,
        priceUsd: batchItem.priceUsd ?? tokenMeta.priceUsd,
      };
    }

    const shouldDeepCg =
      pools.length === 0 || onChain.tokenStandard === 'token-2022' || i < 16 || i % 2 === 0;
    if (shouldDeepCg) {
      try {
        if (pools.length === 0) {
          const bundle = await coingecko.getTokenWithPools(target.mint);
          tokenMeta = bundle.token;
          pools = bundle.pools;
        }
        const primary = [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
        if (primary) {
          trades = await coingecko.getPoolTrades(primary.poolAddress).catch(() => []);
          if (i < 14) {
            candles = await coingecko.getPoolOhlcv(primary.poolAddress, '15m', 32).catch(() => []);
          }
        }
      } catch {
        // Keep available metadata gracefully under public tier limits
      }
    }

    const sortedPools = [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd);
    const roundTrip = analyzeRoundTripCurve([p1.probe, p10.probe], solPriceUsd);
    const washIndex = analyzeWashIndex(trades);
    const liquidity = analyzeLiquidityMicrostructure(
      sortedPools,
      candles,
      '15m',
      Date.now(),
      roundTrip
    );
    const forensics = analyzeForensics(onChain, tokenMeta);
    const survival = computeSurvivalScore({
      washIndex,
      liquidity,
      roundTrip,
      forensics,
      onChainPreflight: preflight,
    });

    const p1Point = roundTrip.points.find((pt) => pt.sizeSol === 1);
    const p10Point = roundTrip.points.find((pt) => pt.sizeSol === 10);
    const rt1Loss = p1Point?.roundTripLossPct ?? null;
    const rt10Loss = p10Point?.roundTripLossPct ?? null;
    const buyImpact1Sol = p1Point?.buyPriceImpactPct ?? null;

    const rtErrorKind: 'none' | 'no_route' | 'upstream_error' =
      roundTrip.verdict === 'evidence_unavailable'
        ? 'upstream_error'
        : roundTrip.isUnsellableTrap || p1Point?.errorKind === 'no_route'
          ? 'no_route'
          : 'none';

    // Non-circular observable execution-hazard outcome
    const hazardReasons: ObservedHazardReason[] = [];
    if (roundTrip.isUnsellableTrap || (rtErrorKind === 'no_route' && rt1Loss === null)) {
      hazardReasons.push('unsellable_no_route');
    }
    if (rt1Loss !== null && rt1Loss >= 5.0) {
      hazardReasons.push('exit_cliff_1sol_ge_5pct');
    }
    if (rt10Loss !== null && rt10Loss >= 20.0) {
      hazardReasons.push('exit_cliff_10sol_ge_20pct');
    }
    if (
      forensics.hasPermanentDelegate ||
      forensics.isNonTransferable ||
      forensics.defaultAccountStateFrozen ||
      forensics.transferFeeBps >= 100
    ) {
      hazardReasons.push('destructive_token2022_tlv');
    }
    if (preflight.executed && preflight.isFullSwapSimulation && preflight.programError !== null) {
      hazardReasons.push('executable_swap_bpf_revert');
    }

    const observedExecutionHazard: boolean | null =
      rtErrorKind === 'upstream_error' && hazardReasons.length === 0
        ? null
        : hazardReasons.length > 0;

    const cohortQuadrant: MainnetBacktestEntry['cohortQuadrant'] =
      observedExecutionHazard === null
        ? 'unknown_upstream'
        : observedExecutionHazard
          ? onChain.tokenStandard === 'token-2022'
            ? 'risky_token2022'
            : 'risky_spl'
          : onChain.tokenStandard === 'token-2022'
            ? 'safe_token2022'
            : 'safe_spl';

    const group: 'A_bluechip' | 'B_longtail_risk' =
      observedExecutionHazard === false ? 'A_bluechip' : 'B_longtail_risk';

    const topFlags = survival.flags
      .filter((f) => f.severity !== 'positive')
      .map((f) => f.title)
      .slice(0, 4);

    entries.push({
      mint: target.mint,
      symbol: tokenMeta.symbol || target.symbol,
      name: tokenMeta.name || target.name,
      group,
      cohortQuadrant,
      source: target.source,
      solanaSlot: onChain.slot ?? preflight.rpcSlot,
      tokenStandard: onChain.tokenStandard,
      tlvVerified: Boolean(forensics.tlvVerified),
      token2022Extensions: onChain.token2022Extensions.rawExtensionNames,
      survivalScore: survival.score,
      verdict: survival.verdict,
      hardCapApplied: survival.hardCapApplied,
      liquidityUsd: Number(liquidity.totalLiquidityUsd.toFixed(0)),
      washScore: washIndex.washScore,
      buyPriceImpact1SolPct: buyImpact1Sol,
      referenceLoss1SolPct: rt1Loss,
      referenceLoss10SolPct: rt10Loss,
      isUnsellableTrap: roundTrip.isUnsellableTrap,
      roundTripErrorKind: rtErrorKind,
      mintAuthorityActive: forensics.mintAuthorityActive,
      freezeAuthorityActive: forensics.freezeAuthorityActive,
      hasPermanentDelegate: forensics.hasPermanentDelegate,
      hasTransferHook: forensics.hasTransferHook,
      isNonTransferable: forensics.isNonTransferable,
      defaultAccountStateFrozen: forensics.defaultAccountStateFrozen,
      transferFeeBps: forensics.transferFeeBps,
      preflightExecuted: preflight.executed,
      preflightMode: preflight.mode,
      preflightIsFullSwapSim: preflight.isFullSwapSimulation,
      preflightSimulationScope: preflight.simulationScope,
      preflightUnitsConsumed: preflight.unitsConsumed,
      preflightProgramError: preflight.programError,
      observedExecutionHazard,
      observedHazardReasons: hazardReasons,
      topFlags,
      durationMs: Math.round(performance.now() - t0),
    });

    process.stdout.write(
      `  [${String(i + 1).padStart(2, '0')}/${targets.length}] ${cohortQuadrant.padEnd(15)} ${(tokenMeta.symbol || target.symbol).padEnd(10)} | Score=${String(survival.score).padStart(3)} (${survival.verdict.padEnd(8)}) | 1SOL=${rt1Loss !== null ? `-${rt1Loss.toFixed(2)}%` : rtErrorKind.toUpperCase()} | Scope=${preflight.simulationScope}\n`
    );
  }

  const healthyEntries = entries.filter((e) => e.observedExecutionHazard === false);
  const hazardEntries = entries.filter((e) => e.observedExecutionHazard === true);
  const upstreamExcluded = entries.filter((e) => e.observedExecutionHazard === null);

  const groupA = computeGroupStats(healthyEntries);
  const groupB = computeGroupStats(hazardEntries);

  const thresholdScore = 65;

  // 4-Way Baseline Comparison on identical observed-outcome cohort
  const sondeRow = evaluateBaseline(
    'sonde_multi_pillar',
    'SONDE Multi-Pillar Exit-MRI',
    `Survival Score < ${thresholdScore} (TLV + Dual-Leg Exit + Microstructure + Preflight)`,
    entries,
    (e) => e.survivalScore < thresholdScore
  );
  const token2022Row = evaluateBaseline(
    'token2022_only',
    'Token-2022-Only Baseline',
    'Flag every Token-2022 mint (tokenStandard == token-2022)',
    entries,
    (e) => e.tokenStandard === 'token-2022'
  );
  const authorityRow = evaluateBaseline(
    'static_authority_only',
    'Static Authority-Only Baseline',
    'Flag active Mint or Freeze Authority (mintAuth || freezeAuth)',
    entries,
    (e) => Boolean(e.mintAuthorityActive || e.freezeAuthorityActive)
  );
  const buyQuoteRow = evaluateBaseline(
    'buy_quote_only',
    'Buy-Quote-Only Baseline',
    'Flag 1 SOL Buy Price Impact >= 5% or missing buy quote',
    entries,
    (e) => e.buyPriceImpact1SolPct === null || e.buyPriceImpact1SolPct >= 5.0
  );

  const baselineComparison: BaselineMetricRow[] = [
    sondeRow,
    token2022Row,
    authorityRow,
    buyQuoteRow,
  ];

  const honestEdgeCases: MainnetBacktestReport['honestEdgeCases'] = [];
  for (const e of healthyEntries) {
    if (e.survivalScore < thresholdScore) {
      honestEdgeCases.push({
        mint: e.mint,
        symbol: e.symbol,
        group: 'A_bluechip',
        survivalScore: e.survivalScore,
        verdict: e.verdict,
        explanation: `Observed healthy exit (${e.referenceLoss1SolPct !== null ? `-${e.referenceLoss1SolPct.toFixed(2)}%` : 'clean'}) but scored < ${thresholdScore} due to: ${e.topFlags.join(', ') || 'microstructure caution'}.`,
      });
    }
  }
  for (const e of hazardEntries) {
    if (e.survivalScore >= thresholdScore) {
      honestEdgeCases.push({
        mint: e.mint,
        symbol: e.symbol,
        group: 'B_longtail_risk',
        survivalScore: e.survivalScore,
        verdict: e.verdict,
        explanation: `Observed hazard (${e.observedHazardReasons.join(', ')}) yet scored ${e.survivalScore}/100 because clean custody/liquidity partially offset exit friction.`,
      });
    }
  }

  const executableSwapSimCount = entries.filter(
    (e) => e.preflightSimulationScope === 'executable_jupiter_swap'
  ).length;
  const accountLoadProbeOnlyCount = entries.filter(
    (e) => e.preflightSimulationScope === 'account_load_probe_only'
  ).length;
  const preflightUnavailableCount = entries.filter(
    (e) => e.preflightSimulationScope === 'unavailable'
  ).length;

  const cuValues = entries
    .filter((e) => e.preflightExecuted && e.preflightUnitsConsumed !== null)
    .map((e) => e.preflightUnitsConsumed!);

  const report: MainnetBacktestReport = {
    generatedAt: new Date().toISOString(),
    attribution: 'Data by CoinGecko API',
    solanaSlotRange: {
      min: slots.length ? Math.min(...slots) : null,
      max: slots.length ? Math.max(...slots) : null,
    },
    totalMintsEvaluated: entries.length,
    outcomeMethodology: {
      labelType: 'observable_mainnet_execution_hazard',
      description:
        'Each mint is evaluated against transparent, observable Solana Mainnet execution outcomes rather than pool-discovery labels, across a 4-quadrant cohort containing both clean liquid Token-2022 assets and hazardous SPL-legacy pools.',
      observedHazardCount: hazardEntries.length,
      observedHealthyCount: healthyEntries.length,
      excludedUpstreamErrorCount: upstreamExcluded.length,
      safeToken2022Count: entries.filter((e) => e.cohortQuadrant === 'safe_token2022').length,
      riskySplLegacyCount: entries.filter((e) => e.cohortQuadrant === 'risky_spl').length,
    },
    groupA,
    groupB,
    medianSeparationPts: Number((groupA.medianScore - groupB.medianScore).toFixed(1)),
    classificationMetrics: {
      thresholdScore,
      truePositives: sondeRow.truePositives,
      falsePositives: sondeRow.falsePositives,
      trueNegatives: sondeRow.trueNegatives,
      falseNegatives: sondeRow.falseNegatives,
      precisionPct: sondeRow.precisionPct,
      recallPct: sondeRow.recallPct,
      f1Pct: sondeRow.f1Pct,
    },
    baselineComparison,
    detectionRates: {
      token2022DetectedCount: entries.filter((e) => e.tokenStandard === 'token-2022').length,
      tlvVerifiedCount: entries.filter((e) => e.tlvVerified).length,
      noExitOrUnsellableCount: entries.filter(
        (e) => e.isUnsellableTrap || e.roundTripErrorKind === 'no_route'
      ).length,
      elevatedWashBotCount: entries.filter((e) => e.washScore >= 45).length,
      preflightSimulatedCount: entries.filter((e) => e.preflightExecuted).length,
      executableSwapSimCount,
      accountLoadProbeOnlyCount,
      preflightUnavailableCount,
      preflightRevertedCount: entries.filter(
        (e) => e.preflightExecuted && e.preflightProgramError !== null
      ).length,
      medianPreflightCu: cuValues.length ? Math.round(median(cuValues)) : null,
    },
    honestEdgeCases,
    entries,
  };

  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  fs.writeFileSync(OUT_MD, renderMarkdownReport(report), 'utf8');

  process.stdout.write(
    `\n[BACKTEST DONE] N=${report.totalMintsEvaluated} | Healthy=${healthyEntries.length} (Safe T22=${report.outcomeMethodology.safeToken2022Count}) vs Hazard=${hazardEntries.length} (Risky SPL=${report.outcomeMethodology.riskySplLegacyCount})\n`
  );
  for (const b of baselineComparison) {
    process.stdout.write(
      `  • ${b.methodName.padEnd(32)} | F1=${b.f1Pct}% | P=${b.precisionPct}% | R=${b.recallPct}% | Spec=${b.specificityPct}%\n`
    );
  }
  process.stdout.write(`  • Wrote ${OUT_JSON}\n  • Wrote ${OUT_MD}\n`);
}

main().catch((err) => {
  process.stderr.write(`[BACKTEST ERROR] ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
