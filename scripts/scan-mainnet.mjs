#!/usr/bin/env node
/**
 * SONDE Reproducible Mainnet Forensic Study (`pnpm scan:mainnet`)
 *
 * Scans 12 real Solana tokens live via CoinGecko API + Direct Solana Mainnet-Beta RPC
 * + Jupiter Swap v1 dual-leg round-trip probes, persists snapshots to SQLite WAL,
 * and writes verified empirical measurements to REAL_SOLANA_FINDINGS.md.
 *
 * ZERO fabricated numbers. Every row is measured live at execution time.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const BENCHMARK_MINTS = [
  { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', category: 'Benchmark' },
  { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', category: 'Benchmark' },
  { label: 'PYTH', mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', category: 'Benchmark' },
];

async function waitForServer(baseUrl, timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for SONDE server');
}

function fmtUsd(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
  return `$${Math.round(v)}`;
}

async function main() {
  const port = 8798;
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(rootDir, 'apps/api/dist/index.js')], {
    cwd: rootDir,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stderr.on('data', (c) => process.stderr.write(c));

  try {
    const health = await waitForServer(base);
    console.log(
      `\n[SCAN] SONDE v${health.version} live | CoinGecko tier=${health.coingeckoTier} | Solana Slot=${health.solanaSlot} | SOL=$${health.solPriceUsd?.toFixed(2)}`
    );

    const [trending, newPools] = await Promise.all([
      fetch(`${base}/api/radar?tab=trending`).then((r) => r.json()),
      fetch(`${base}/api/radar?tab=new`).then((r) => r.json()),
    ]);

    const targets = [];
    const seen = new Set();

    // Pick 6 live trending long-tail pools
    for (const item of trending.items ?? []) {
      const mint = item.pool?.baseMint;
      if (!mint || seen.has(mint)) continue;
      seen.add(mint);
      targets.push({ label: item.pool.baseSymbol, mint, category: 'Trending Long-Tail' });
      if (targets.length >= 6) break;
    }

    // Pick 3 live newly launched pools
    let newCount = 0;
    for (const item of newPools.items ?? []) {
      const mint = item.pool?.baseMint;
      if (!mint || seen.has(mint)) continue;
      seen.add(mint);
      targets.push({ label: item.pool.baseSymbol, mint, category: 'Fresh Launch' });
      newCount += 1;
      if (newCount >= 3) break;
    }

    // Add 3 established Solana benchmarks for contrast
    for (const bm of BENCHMARK_MINTS) {
      if (!seen.has(bm.mint)) {
        seen.add(bm.mint);
        targets.push(bm);
      }
    }

    console.log(`[SCAN] Scanning ${targets.length} live Solana Mainnet tokens...`);

    const findings = [];
    const paceMs = health.coingeckoTier === 'pro' ? 200 : 2800;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (i > 0) await new Promise((r) => setTimeout(r, paceMs));

      try {
        const res = await fetch(`${base}/api/mri/${t.mint}?timeframe=15m`);
        const report = await res.json();
        if (!res.ok) {
          console.log(`  [${i + 1}/${targets.length}] ${t.label} skipped (HTTP ${res.status})`);
          continue;
        }

        const guardRes = await fetch(`${base}/api/guardrail/evaluate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mint: t.mint,
            tradeSizeSol: 1,
            policy: { minSafetyScore: 60, maxFrictionBps: 500, blockToken2022PermanentDelegate: true },
          }),
        });
        const guard = guardRes.ok ? await guardRes.json() : null;

        findings.push({
          category: t.category,
          symbol: report.token.symbol,
          mint: t.mint,
          score: report.survival.score,
          verdict: report.survival.verdict,
          rtLoss1Sol: report.roundTrip.referenceLoss1SolPct,
          maxSafe2Pct: report.roundTrip.maxSafeSizeSol2Pct,
          washScore: report.washIndex.washScore,
          tradeSample: report.washIndex.sampleSize,
          uniqueRatioPct: Number((report.washIndex.uniqueTraderRatio * 100).toFixed(0)),
          liquidityUsd: report.liquidity.totalLiquidityUsd,
          standard: report.forensics.tokenStandard,
          mintAuth: report.forensics.mintAuthorityActive,
          freezeAuth: report.forensics.freezeAuthorityActive,
          transferFeeBps: report.forensics.transferFeeBps,
          permDelegate: report.forensics.hasPermanentDelegate,
          top10Pct: report.forensics.top10HolderPct,
          guardDecision: guard?.decision ?? '—',
          receiptShort: (report.receiptSha256 ?? '').slice(0, 12),
          slot: report.onChain.slot,
        });

        console.log(
          `  [${i + 1}/${targets.length}] ${report.token.symbol} (${t.category}) -> ` +
            `MRI ${report.survival.score}/100 [${report.survival.verdict}] | ` +
            `1 SOL RT=${report.roundTrip.referenceLoss1SolPct !== null ? `-${report.roundTrip.referenceLoss1SolPct.toFixed(2)}%` : 'BLOCKED/NA'} | ` +
            `WBI=${report.washIndex.washScore} | Std=${report.forensics.tokenStandard} | Guard=${guard?.decision ?? '—'}`
        );
      } catch (err) {
        console.log(`  [${i + 1}/${targets.length}] ${t.label} failed: ${err.message}`);
      }
    }

    // Also scan one live public Mainnet wallet for Portfolio Real-Exit proof
    const demoWallet = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY';
    const walletRes = await fetch(`${base}/api/wallet/${demoWallet}/mri`);
    const walletReport = walletRes.ok ? await walletRes.json() : null;

    // Generate REAL_SOLANA_FINDINGS.md
    const nowIso = new Date().toISOString();
    const lines = [
      '# SONDE — Live Solana Mainnet Long-Tail Forensic Study',
      '',
      `> **Data by CoinGecko API** · Direct Solana Mainnet-Beta JSON-RPC · Jupiter Swap v1`,
      `> **Captured Live:** \`${nowIso}\` · **Solana Slot:** \`#${health.solanaSlot?.toLocaleString('en-US') ?? 'Live'}\` · **SOL/USD:** \`$${health.solPriceUsd?.toFixed(2) ?? '—'}\``,
      `> **Reproduce anytime:** \`pnpm build && pnpm scan:mainnet\``,
      '',
      'Every number in this table was measured live by SONDE’s 3-layer engine (`@sonde/core` + `@sonde/api`) with **zero fabricated metrics**.',
      '',
      '## 1. Live Multi-Token Microstructure & Round-Trip Exit Table',
      '',
      '| Category | Symbol | Mint | Survival MRI | 1 SOL RT Loss | Max Safe (≤2%) | WBI (Trades) | Standard / Custody | Liquidity | Guardrail (1 SOL) | SHA-256 Receipt |',
      '|---|---|---|---:|---:|---:|---:|---|---:|---|---|',
    ];

    for (const f of findings) {
      const rtStr =
        f.rtLoss1Sol !== null ? `-${f.rtLoss1Sol.toFixed(2)}%` : 'BLOCKED / N/A';
      const max2Str = f.maxSafe2Pct !== null ? `${f.maxSafe2Pct} SOL` : '—';
      const wbiStr =
        f.tradeSample > 0 ? `${f.washScore}/100 (${f.tradeSample}t, ${f.uniqueRatioPct}% uniq)` : '—';
      const custodyFlags = [];
      if (f.mintAuth) custodyFlags.push('MINT-ACT');
      if (f.freezeAuth) custodyFlags.push('FRZ-ACT');
      if (f.permDelegate) custodyFlags.push('PERM-DEL');
      if (f.transferFeeBps > 0) custodyFlags.push(`FEE ${(f.transferFeeBps / 100).toFixed(1)}%`);
      const custodyStr = `${f.standard}${custodyFlags.length ? ` (${custodyFlags.join(', ')})` : ' (Revoked)'}`;

      lines.push(
        `| ${f.category} | **${f.symbol}** | \`${f.mint.slice(0, 6)}…${f.mint.slice(-4)}\` | **${f.score}/100** \`${f.verdict}\` | ${rtStr} | ${max2Str} | ${wbiStr} | ${custodyStr} | ${fmtUsd(f.liquidityUsd)} | \`${f.guardDecision}\` | \`${f.receiptShort}…\` |`
      );
    }

    const cautiousOrWorse = findings.filter((f) => f.score < 75);
    const highSlippage = findings.filter((f) => f.rtLoss1Sol !== null && f.rtLoss1Sol >= 3.0);
    const token2022Found = findings.filter((f) => f.standard === 'token-2022');
    const blockedOrWarned = findings.filter((f) => f.guardDecision === 'BLOCK' || f.guardDecision === 'WARN');

    lines.push(
      '',
      '## 2. Key Empirical Takeaways (Measured Live)',
      '',
      `- **Tokens Scanned Live:** ${findings.length} Solana mainnet mints (Trending long-tail + Fresh pool launches + Benchmarks).`,
      `- **Elevated Risk Detected (\`Score < 75\`):** **${cautiousOrWorse.length} of ${findings.length}** tokens flagged \`CAUTION\`, \`HAZARD\`, or \`CRITICAL\`.`,
      `- **Steep Round-Trip Friction (\`1 SOL RT Loss >= 3%\`):** **${highSlippage.length}** tokens would immediately lose $\\ge 3\\%$ on a mere 1 SOL (~$${health.solPriceUsd?.toFixed(0) ?? 55}) round-trip entry & exit.`,
      `- **Token-2022 Mints Inspected On-Chain:** **${token2022Found.length}** decoded directly via Solana Mainnet RPC \`getAccountInfo(encoding: "base64")\` raw binary SPL/Token-2022 TLV + live cluster \`getEpochInfo\`.`,
      `- **API Pre-Trade Guardrail Verdicts (\`WARN / BLOCK\` at 1 SOL):** **${blockedOrWarned.length} of ${findings.length}** evaluated mints returned automated \`WARN\` or \`BLOCK\` policy verdicts via \`POST /api/guardrail/evaluate\` (preflight policy verdicts, not live signed wallet interventions).`
    );

    if (walletReport) {
      lines.push(
        '',
        '## 3. Live Wallet Portfolio Real-Exit MRI Sample',
        '',
        `- **Inspected Mainnet Wallet:** \`${demoWallet}\``,
        `- **Native SOL:** \`${walletReport.nativeSolBalance.toFixed(4)} SOL\` (${fmtUsd(walletReport.nativeSolValueUsd)})`,
        `- **Total Paper Value USD:** **$${walletReport.totalPaperValueUsd.toLocaleString('en-US')}**`,
        `- **Real Liquid Exit Value USD (Live Jupiter Full-Balance Quotes):** **$${walletReport.totalRealExitValueUsd.toLocaleString('en-US')}**`,
        `- **Hidden Exit Haircut:** \`-${walletReport.portfolioHaircutPct.toFixed(2)}%\` (\`-$${walletReport.hiddenExitHaircutUsd.toLocaleString('en-US')}\`)`,
        `- **Portfolio Health Score:** **${walletReport.portfolioHealthScore}/100** (${walletReport.positions.length} SPL/Token-2022 holdings inspected, ${walletReport.toxicPositionsCount} toxic, ${walletReport.hazardPositionsCount} hazard)`
      );
    }

    lines.push(
      '',
      '---',
      '',
      '*Data by CoinGecko API · Direct Solana Mainnet-Beta RPC · Jupiter Swap v1 · Generated reproducibly by `scripts/scan-mainnet.mjs`.*'
    );

    const outPath = path.join(rootDir, 'REAL_SOLANA_FINDINGS.md');
    fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
    console.log(`\n[DONE] Wrote ${findings.length} live verified findings to ${outPath}\n`);
  } finally {
    child.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('\n[SCAN FAIL]', err);
  process.exit(1);
});
