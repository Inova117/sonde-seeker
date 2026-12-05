#!/usr/bin/env node
/**
 * SONDE V2 Live End-to-End Verification Script
 * Boots the compiled @sonde/api server with SQLite WAL persistence and verifies live responses against:
 *  1. CoinGecko API (Radar trending + Token MRI + OHLCV + 300-swap tape + Batch Wallet Pricing)
 *  2. Direct Solana Mainnet-Beta JSON-RPC (Mint Account + Token-2022 + Wallet SPL/Token-2022 holdings)
 *  3. Live Jupiter Swap v1 (4-size round-trip exit curve + Wallet exact-balance exit + Unsigned MWA tx)
 *  4. SQLite WAL Historical MRI Snapshots (`/api/mri/:mint/history`)
 *  5. B2B / AI-Agent Guardrail API (`POST /api/guardrail/evaluate` + SHA-256 Receipt & `/api/agent-manifest.json`)
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function waitForServer(baseUrl, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for SONDE API server to boot');
}

async function main() {
  const port = 8799;
  const base = `http://127.0.0.1:${port}`;
  const tmpDb = path.join(os.tmpdir(), `sonde-verify-${Date.now()}.sqlite`);

  const child = spawn(process.execPath, [path.join(rootDir, 'apps/api/dist/index.js')], {
    cwd: rootDir,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      SONDE_DB_PATH: tmpDb,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stderr.on('data', (chunk) => process.stderr.write(chunk));

  try {
    // 1. Health & SQLite WAL check
    const health = await waitForServer(base);
    console.log(`\n[VERIFY V2] Live SONDE API booted on ${base}`);
    assert(health.status === 'ok', 'health.status !== ok');
    assert(health.attribution === 'Data by CoinGecko API', 'missing CoinGecko attribution');
    assert(health.persistence?.engine === 'node:sqlite (WAL)', 'SQLite WAL not initialized');
    assert(typeof health.solanaSlot === 'number' && health.solanaSlot > 0, 'invalid Solana RPC slot');
    assert(typeof health.solPriceUsd === 'number' && health.solPriceUsd > 0, 'invalid live SOL price');
    console.log(
      `[PASS] /api/health -> v${health.version} | tier=${health.coingeckoTier} | slot=${health.solanaSlot} | SOL=$${health.solPriceUsd.toFixed(2)} | db=${health.persistence.engine}`
    );

    // 2. Live Radar Trending feed
    const radar = await fetch(`${base}/api/radar?tab=trending`).then((r) => r.json());
    assert(radar.attribution === 'Data by CoinGecko API', 'radar missing CoinGecko attribution');
    assert(Array.isArray(radar.items) && radar.items.length >= 5, 'radar returned too few live pools');
    const topPool = radar.items[0].pool;
    console.log(
      `[PASS] /api/radar?tab=trending -> ${radar.items.length} pools | #1=${topPool.baseSymbol} (${topPool.baseMint}) Liq=$${Math.round(topPool.reserveUsd)}`
    );

    // 3. Full 3-layer Token MRI + SHA-256 Receipt + SQLite Persistence
    const mriRes = await fetch(`${base}/api/mri/${topPool.baseMint}?timeframe=15m`);
    const mri = await mriRes.json();
    assert(mriRes.ok, `MRI HTTP ${mriRes.status}: ${JSON.stringify(mri)}`);
    assert(mri.attribution === 'Data by CoinGecko API', 'MRI missing CoinGecko attribution');
    assert(mri.onChain.verified === true, 'Solana RPC mint account not verified');
    assert(mri.roundTrip.points.length === 4, 'Jupiter round-trip curve did not probe 4 sizes');
    assert(typeof mri.receiptSha256 === 'string' && mri.receiptSha256.length === 64, 'missing SHA-256 receipt');
    console.log(
      `[PASS] /api/mri/${topPool.baseSymbol} (${mri.timingsMs.total}ms) -> ` +
        `Score=${mri.survival.score}/100 (${mri.survival.verdict}) | ` +
        `WBI=${mri.washIndex.washScore} | ` +
        `1 SOL RT=${mri.roundTrip.referenceLoss1SolPct !== null ? mri.roundTrip.referenceLoss1SolPct + '%' : 'N/A'} | ` +
        `SHA256=${mri.receiptSha256.slice(0, 12)}…`
    );

    // 4. Historical MRI SQLite persistence verification
    const histRes = await fetch(`${base}/api/mri/${topPool.baseMint}/history`);
    const hist = await histRes.json();
    assert(histRes.ok && hist.snapshots.length >= 1, 'SQLite MRI history did not persist snapshot');
    assert(hist.snapshots[0].receiptSha256 === mri.receiptSha256, 'SQLite receipt hash mismatch');
    console.log(`[PASS] /api/mri/${topPool.baseSymbol}/history -> ${hist.snapshots.length} SQLite WAL snapshot(s) persisted`);

    // 5. B2B / AI-Agent Pre-Trade Guardrail API + Agent Manifest
    const manifest = await fetch(`${base}/api/agent-manifest.json`).then((r) => r.json());
    assert(manifest.attribution === 'Data by CoinGecko API', 'agent manifest missing CoinGecko attribution');
    assert(manifest.endpoints.some((e) => e.id === 'guardrail_evaluate'), 'manifest missing guardrail endpoint');

    const guardRes = await fetch(`${base}/api/guardrail/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mint: topPool.baseMint,
        tradeSizeSol: 1,
        policy: { minSafetyScore: 60, maxFrictionBps: 500, blockToken2022PermanentDelegate: true },
      }),
    });
    const guard = await guardRes.json();
    assert(guardRes.ok, `Guardrail HTTP ${guardRes.status}: ${JSON.stringify(guard)}`);
    assert(['ALLOW', 'WARN', 'BLOCK'].includes(guard.decision), 'invalid guardrail decision');
    assert(typeof guard.receiptSha256 === 'string' && guard.receiptSha256.length === 64, 'invalid guardrail SHA-256');
    console.log(
      `[PASS] POST /api/guardrail/evaluate -> ${guard.decision} | Score=${guard.survivalScore} | Friction=${guard.estimatedFrictionBps}bps | Receipt=${guard.receiptSha256.slice(0, 12)}…`
    );

    // 6. Real Wallet Portfolio MRI (Paper Value vs Real Liquid Exit Value) on live Mainnet wallet
    const sampleWallet = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY';
    const walletRes = await fetch(`${base}/api/wallet/${sampleWallet}/mri`);
    const walletMri = await walletRes.json();
    assert(walletRes.ok, `Wallet MRI HTTP ${walletRes.status}: ${JSON.stringify(walletMri)}`);
    assert(walletMri.attribution === 'Data by CoinGecko API', 'Wallet MRI missing CoinGecko attribution');
    assert(typeof walletMri.totalPaperValueUsd === 'number', 'invalid wallet paper value');
    assert(typeof walletMri.totalRealExitValueUsd === 'number', 'invalid wallet exit value');
    console.log(
      `[PASS] /api/wallet/${sampleWallet.slice(0, 6)}…/mri -> Paper=$${walletMri.totalPaperValueUsd} | RealExit=$${walletMri.totalRealExitValueUsd} | Haircut=-${walletMri.portfolioHaircutPct}% | Health=${walletMri.portfolioHealthScore}/100 | Positions=${walletMri.positions.length}`
    );

    // 7. Live Jupiter Unsigned VersionedTransaction Build (MWA 2.0 ready)
    const jupMint = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
    const swapRes = await fetch(`${base}/api/swap/prepare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: 'So11111111111111111111111111111111111111112',
        outputMint: jupMint,
        sizeSol: 0.5,
        slippageBps: 100,
      }),
    }).then((r) => r.json());
    assert(swapRes.status === 'unsigned_ready_for_mwa', 'swap prepare did not return unsigned_ready_for_mwa');
    assert(
      typeof swapRes.unsignedTransactionBase64 === 'string' && swapRes.unsignedTransactionBase64.length > 100,
      'missing unsignedTransactionBase64'
    );
    console.log(
      `[PASS] POST /api/swap/prepare -> Unsigned Jupiter VersionedTx built (${swapRes.unsignedTransactionBase64.length} base64 chars, block <= ${swapRes.lastValidBlockHeight})`
    );

    console.log('\nALL 7 LIVE V2 VERIFICATION CHECKS PASSED!\n');
  } finally {
    child.kill('SIGTERM');
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.rmSync(`${tmpDb}${suffix}`, { force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
}

main().catch((err) => {
  console.error('\n[FAIL]', err);
  process.exit(1);
});
