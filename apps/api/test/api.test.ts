import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SPL_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  emptyToken2022Extensions,
  type TokenMriReport,
} from '@sonde/core';
import { loadConfig, type AppConfig } from '../src/config.js';
import { BoundedLruCache, SlidingWindowLimiter, SwrCache } from '../src/cache.js';
import { CircuitBreaker } from '../src/circuitBreaker.js';
import { buildMintAccountPreflightTxBase64 } from '../src/clients/txPreflight.js';
import { SondeStore } from '../src/db/store.js';
import { computeMriReceiptHash } from '../src/services/mriService.js';
import { computeGuardrailReceiptHash } from '../src/services/guardrailService.js';
import { createApp, createDependencies, type AppDependencies } from '../src/server.js';
import { mapOhlcvList, mapRawTrades, toNullableNum } from '../src/clients/coingeckoMappers.js';

const VALID_MINT = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const VALID_WALLET = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY';

function makeTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    ...loadConfig(),
    dbPath: ':memory:',
    coingeckoTier: 'public',
    coingeckoApiKey: '',
    ...overrides,
  };
}

function makeMockMriReport(overrides: Partial<TokenMriReport> = {}): TokenMriReport {
  return {
    mint: VALID_MINT,
    generatedAt: '2026-12-04T20:00:00.000Z',
    attribution: 'Data by CoinGecko API',
    dataTier: 'public',
    solPriceUsd: 60,
    token: {
      mint: VALID_MINT,
      name: 'Jupiter',
      symbol: 'JUP',
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: 'jupiter-exchange-solana',
      description: null,
      websites: [],
      twitterHandle: null,
      telegramHandle: null,
      priceUsd: 0.2,
      fdvUsd: 2_000_000_000,
      marketCapUsd: 600_000_000,
      totalReserveUsd: 12_000_000,
      volume24hUsd: 25_000_000,
      gtScore: 95,
      gtVerified: true,
      holdersCount: 500_000,
      top10HolderPct: 22,
      holders11To20Pct: 8,
      holders21To40Pct: 9,
      holdersRestPct: 61,
      developerAddress: null,
      developerHoldingPct: 0,
      indexerMintAuthority: null,
      indexerFreezeAuthority: null,
      indexerIsHoneypot: 'no',
    },
    primaryPool: null,
    pools: [],
    onChain: {
      verified: true,
      slot: 477_600_999,
      rpcEndpointLabel: 'mainnet-beta',
      programId: SPL_TOKEN_PROGRAM_ID,
      tokenStandard: 'spl-token',
      decimals: 6,
      supplyRaw: '10000000000000000',
      isInitialized: true,
      mintAuthority: null,
      freezeAuthority: null,
      token2022Extensions: emptyToken2022Extensions(),
      error: null,
    },
    ohlcv: { timeframe: '15m', candles: [] },
    recentTrades: [],
    washIndex: {
      sampleSize: 120,
      uniqueTraders: 98,
      uniqueTraderRatio: 0.8167,
      sizeEntropyNormalized: 0.84,
      pingPongWalletRatio: 0.04,
      pingPongVolumeShare: 0.06,
      anomalousTradeRatio: 0,
      burstinessIndex: 0.12,
      washScore: 10,
      classification: 'organic',
    },
    liquidity: {
      poolCount: 4,
      totalLiquidityUsd: 12_000_000,
      primaryPoolLiquidityUsd: 6_000_000,
      primaryPoolSharePct: 50,
      poolConcentrationHhi: 0.34,
      volume24hUsd: 25_000_000,
      turnoverRatio24h: 2.08,
      parkinsonVolatilityPct: 0.8,
      parkinsonAnnualizedPct: 140,
      amihudBpsPer1kUsd: 0.5,
      poolAgeHours: 8000,
    },
    forensics: {
      tokenStandard: 'spl-token',
      rpcVerified: true,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      hasHiddenTransferFee: false,
      transferFeeBps: 0,
      hasPermanentDelegate: false,
      isNonTransferable: false,
      defaultAccountStateFrozen: false,
      top10HolderPct: 22,
      holdersCount: 500_000,
      developerHoldingPct: 0,
      sourceDiscrepancyDetected: false,
      discrepancyDetails: null,
    },
    roundTrip: {
      available: true,
      solPriceUsd: 60,
      points: [
        {
          sizeSol: 0.25,
          sizeUsd: 15,
          buySuccess: true,
          sellSuccess: true,
          buyPriceImpactPct: 0.05,
          sellPriceImpactPct: 0.05,
          roundTripLossPct: 0.1,
          asymmetryRatio: 1,
          solReturned: 0.24975,
          routeLabels: ['Raydium'],
          error: null,
        },
        {
          sizeSol: 1,
          sizeUsd: 60,
          buySuccess: true,
          sellSuccess: true,
          buyPriceImpactPct: 0.06,
          sellPriceImpactPct: 0.06,
          roundTripLossPct: 0.12,
          asymmetryRatio: 1,
          solReturned: 0.9988,
          routeLabels: ['Raydium'],
          error: null,
        },
      ],
      referenceLoss1SolPct: 0.12,
      maxSafeSizeSol2Pct: 25,
      maxSafeSizeSol5Pct: 25,
      isUnsellableTrap: false,
      hasAsymmetricExitTrap: false,
      verdict: 'clean',
    },
    survival: {
      score: 94,
      verdict: 'CLEAR',
      hardCapApplied: null,
      pillars: { execution: 98, custody: 100, microstructure: 90, depth: 95 },
      flags: [],
    },
    receiptSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    timingsMs: { total: 420, coingecko: 180, solanaRpc: 90, jupiter: 150 },
    ...overrides,
  };
}

const openDeps: AppDependencies[] = [];
afterEach(() => {
  while (openDeps.length > 0) {
    openDeps.pop()?.store.close();
  }
});

function createTrackedDeps(overrides: Partial<AppConfig> = {}): AppDependencies {
  const deps = createDependencies(makeTestConfig(overrides));
  openDeps.push(deps);
  return deps;
}

describe('@sonde/api — 1. SwrCache & SlidingWindowLimiter', () => {
  it('coalesces concurrent in-flight loads into a single upstream call', async () => {
    const cache = new SwrCache(10);
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { price: 55.4 };
    };
    const [a, b, c] = await Promise.all([
      cache.getOrLoad('sol', 5000, 10000, loader),
      cache.getOrLoad('sol', 5000, 10000, loader),
      cache.getOrLoad('sol', 5000, 10000, loader),
    ]);
    expect(calls).toBe(1);
    expect([a.price, b.price, c.price]).toEqual([55.4, 55.4, 55.4]);
  });

  it('evicts oldest entry when LRU maxEntries capacity is exceeded', async () => {
    const cache = new SwrCache(2);
    await cache.getOrLoad('k1', 5000, 5000, async () => 1);
    await cache.getOrLoad('k2', 5000, 5000, async () => 2);
    await cache.getOrLoad('k3', 5000, 5000, async () => 3);
    expect(cache.size()).toBe(2);

    let reloaded = false;
    await cache.getOrLoad('k1', 5000, 5000, async () => {
      reloaded = true;
      return 10;
    });
    expect(reloaded).toBe(true);
  });

  it('serves stale value immediately while refreshing in background during SWR window', async () => {
    const cache = new SwrCache(10);
    let version = 1;
    const first = await cache.getOrLoad('swr', 15, 2000, async () => version);
    expect(first).toBe(1);

    await new Promise((r) => setTimeout(r, 25));
    version = 2;
    const servedStale = await cache.getOrLoad('swr', 5000, 10000, async () => version);
    expect(servedStale).toBe(1);

    await new Promise((r) => setTimeout(r, 15));
    const fresh = await cache.getOrLoad('swr', 5000, 10000, async () => 999);
    expect(fresh).toBe(2);
  });

  it('enforces minimum spacing between consecutive requests in SlidingWindowLimiter', async () => {
    const limiter = new SlidingWindowLimiter(10, 60_000, 40);
    const t0 = performance.now();
    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeGreaterThanOrEqual(70);
  });
});

describe('@sonde/api — 2. SQLite WAL Persistence, Drift & Watchlist', () => {
  it('persists MRI snapshots in chronological history and generates drift alerts on deterioration', () => {
    const store = new SondeStore(':memory:');
    try {
      const first = store.recordMriSnapshot({
        mint: VALID_MINT,
        symbol: 'JUP',
        survivalScore: 88,
        verdict: 'CLEAR',
        liquidityUsd: 1_000_000,
        washScore: 12,
        referenceLoss1SolPct: 0.2,
        priceUsd: 0.5,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        hasPermanentDelegate: false,
        receiptSha256: 'hash-1',
        createdAt: '2026-12-04T19:00:00Z',
      });
      expect(first.drift).toBeNull();
      expect(first.newAlerts).toHaveLength(0);

      const second = store.recordMriSnapshot({
        mint: VALID_MINT,
        symbol: 'JUP',
        survivalScore: 52, // -36 pts critical drop
        verdict: 'CAUTION',
        liquidityUsd: 400_000, // -60% liquidity drain
        washScore: 65, // +53 wash spike
        referenceLoss1SolPct: 5.5, // +5.3% friction spike
        priceUsd: 0.35,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        hasPermanentDelegate: false,
        receiptSha256: 'hash-2',
        createdAt: '2026-12-04T20:00:00Z',
      });

      expect(second.drift?.scoreDelta).toBe(-36);
      expect(second.newAlerts.length).toBeGreaterThanOrEqual(4);

      const history = store.getMriHistory(VALID_MINT, 10);
      expect(history).toHaveLength(2);
      expect(history[0]!.survivalScore).toBe(88);
      expect(history[1]!.survivalScore).toBe(52);

      const alerts = store.listAlerts({ mint: VALID_MINT });
      expect(alerts.length).toBeGreaterThanOrEqual(4);
      expect(store.getStats().snapshots).toBe(2);
    } finally {
      store.close();
    }
  });

  it('supports SQLite watchlist upsert, update, listing with latest snapshot, and deletion', () => {
    const store = new SondeStore(':memory:');
    try {
      store.upsertWatchlist({
        mint: VALID_MINT,
        symbol: 'JUP',
        name: 'Jupiter',
        minSurvivalScore: 65,
      });
      store.upsertWatchlist({
        mint: VALID_MINT,
        symbol: 'JUP',
        name: 'Jupiter Protocol',
        minSurvivalScore: 70,
      });

      const list = store.listWatchlist();
      expect(list).toHaveLength(1);
      expect(list[0]!.name).toBe('Jupiter Protocol');
      expect(list[0]!.minSurvivalScore).toBe(70);

      expect(store.removeWatchlist(VALID_MINT)).toBe(true);
      expect(store.removeWatchlist(VALID_MINT)).toBe(false);
      expect(store.listWatchlist()).toHaveLength(0);
    } finally {
      store.close();
    }
  });
});

describe('@sonde/api — 3. Cryptographic SHA-256 Receipts & Guardrail API', () => {
  it('produces deterministic 64-hex SHA-256 receipts for identical MRI inputs', () => {
    const input = {
      mint: VALID_MINT,
      generatedAt: '2026-12-04T20:00:00Z',
      solanaSlot: 477_600_000,
      survivalScore: 85,
      verdict: 'CLEAR',
      referenceLoss1SolPct: 0.15,
      washScore: 14,
      totalLiquidityUsd: 500_000,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      hasPermanentDelegate: false,
    };
    const h1 = computeMriReceiptHash(input);
    const h2 = computeMriReceiptHash(input);
    const h3 = computeMriReceiptHash({ ...input, survivalScore: 84 });
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('evaluates POST /api/guardrail/evaluate -> ALLOW with valid SHA-256 receipt on clean token', async () => {
    const deps = createTrackedDeps();
    vi.spyOn(deps.mriService, 'generateTokenMri').mockResolvedValue(makeMockMriReport());
    const app = createApp(deps);

    const res = await app.request('/api/guardrail/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mint: VALID_MINT,
        tradeSizeSol: 1,
        policy: { minSafetyScore: 75, maxFrictionBps: 200 },
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      decision: string;
      receiptSha256: string;
      attribution: string;
      violations: unknown[];
    };
    expect(body.decision).toBe('ALLOW');
    expect(body.receiptSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(body.attribution).toBe('Data by CoinGecko API');
    expect(body.violations).toHaveLength(0);
  });

  it('evaluates POST /api/guardrail/evaluate -> BLOCK on Token-2022 permanentDelegate trap', async () => {
    const deps = createTrackedDeps();
    const base = makeMockMriReport();
    vi.spyOn(deps.mriService, 'generateTokenMri').mockResolvedValue({
      ...base,
      forensics: { ...base.forensics, hasPermanentDelegate: true },
      survival: { ...base.survival, score: 15, verdict: 'CRITICAL' },
    });
    const app = createApp(deps);

    const res = await app.request('/api/guardrail/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mint: VALID_MINT,
        tradeSizeSol: 1,
        policy: { blockToken2022PermanentDelegate: true },
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { decision: string; violations: Array<{ rule: string }> };
    expect(body.decision).toBe('BLOCK');
    expect(body.violations.some((v) => v.rule === 'TOKEN2022_PERMANENT_DELEGATE')).toBe(true);
  });

  it('rejects invalid guardrail payloads with HTTP 400 and produces verifiable guardrail receipt hash', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const bad = await app.request('/api/guardrail/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mint: 'bad-mint', tradeSizeSol: -5 }),
    });
    expect(bad.status).toBe(400);

    const hash = computeGuardrailReceiptHash({
      mint: VALID_MINT,
      tradeSizeSol: 1,
      decision: 'ALLOW',
      survivalScore: 90,
      estimatedFrictionBps: 12,
      solanaSlot: 123,
      evaluatedAt: '2026-12-04T20:00:00Z',
      mriReceiptSha256: 'abc',
    });
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('exposes machine-readable GET /api/agent-manifest.json with CoinGecko attribution', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const res = await app.request('/api/agent-manifest.json');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      attribution: string;
      capabilities: string[];
      endpoints: Array<{ id: string }>;
    };
    expect(body.attribution).toBe('Data by CoinGecko API');
    expect(body.capabilities).toContain('deterministic_pre_trade_guardrail_receipt');
    expect(body.endpoints.some((e) => e.id === 'guardrail_evaluate')).toBe(true);
    expect(body.endpoints.some((e) => e.id === 'wallet_portfolio_mri')).toBe(true);
  });
});

describe('@sonde/api — 4. Wallet Portfolio MRI, History & Live SSE Endpoints', () => {
  it('validates Solana wallet addresses and computes Paper vs Real Liquid Exit Value on GET /api/wallet/:address/mri', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const bad = await app.request('/api/wallet/invalid-wallet!!!/mri');
    expect(bad.status).toBe(400);

    vi.spyOn(deps.coingecko, 'getSolPriceUsd').mockResolvedValue(50);
    vi.spyOn(deps.solanaRpc, 'getWalletTokenHoldings').mockResolvedValue({
      slot: 477_600_555,
      nativeSolBalance: 4.0, // $200 native SOL
      holdings: [
        {
          mint: VALID_MINT,
          tokenStandard: 'spl-token',
          amountRaw: '1000000000',
          decimals: 6,
          uiAmount: 1000,
        },
        {
          mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
          tokenStandard: 'token-2022',
          amountRaw: '500000000',
          decimals: 6,
          uiAmount: 500,
        },
      ],
    });
    vi.spyOn(deps.coingecko, 'getBatchTokensMetadata').mockResolvedValue(
      new Map([
        [VALID_MINT, { symbol: 'JUP', name: 'Jupiter', imageUrl: null, priceUsd: 0.5 }], // $500 paper
        [
          'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
          { symbol: 'TOXIC', name: 'Toxic Token', imageUrl: null, priceUsd: 0.6 }, // $300 paper
        ],
      ])
    );
    vi.spyOn(deps.solanaRpc, 'inspectMintAccount').mockImplementation(async (mint) => {
      if (mint === VALID_MINT) {
        return {
          verified: true,
          slot: 477_600_555,
          rpcEndpointLabel: 'mainnet-beta',
          programId: SPL_TOKEN_PROGRAM_ID,
          tokenStandard: 'spl-token',
          decimals: 6,
          supplyRaw: '1000000',
          isInitialized: true,
          mintAuthority: null,
          freezeAuthority: null,
          token2022Extensions: emptyToken2022Extensions(),
          error: null,
        };
      }
      return {
        verified: true,
        slot: 477_600_555,
        rpcEndpointLabel: 'mainnet-beta',
        programId: TOKEN_2022_PROGRAM_ID,
        tokenStandard: 'token-2022',
        decimals: 6,
        supplyRaw: '1000000',
        isInitialized: true,
        mintAuthority: 'ActiveMinter111',
        freezeAuthority: null,
        token2022Extensions: {
          ...emptyToken2022Extensions(),
          hasPermanentDelegate: true,
          permanentDelegateAddress: 'EvilSeizer111',
        },
        error: null,
      };
    });
    vi.spyOn(deps.jupiter, 'getQuote').mockImplementation(async ({ inputMint }) => {
      if (inputMint === VALID_MINT) {
        return {
          inputMint,
          inAmount: '1000000000',
          outputMint: 'So11111111111111111111111111111111111111112',
          outAmount: '9900000000', // 9.9 SOL = $495 real exit
          otherAmountThreshold: '9800000000',
          swapMode: 'ExactIn',
          slippageBps: 300,
          priceImpactPct: '0.01',
        };
      }
      throw new Error('No route found'); // TOXIC is unsellable
    });

    const res = await app.request(`/api/wallet/${VALID_WALLET}/mri`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      attribution: string;
      totalPaperValueUsd: number;
      totalRealExitValueUsd: number;
      trappedToxicValueUsd: number;
      toxicPositionsCount: number;
      positions: Array<{ symbol: string; riskLevel: string; sellable: boolean }>;
    };
    expect(body.attribution).toBe('Data by CoinGecko API');
    // Paper = 200 SOL + 500 JUP + 300 TOXIC = 1000
    expect(body.totalPaperValueUsd).toBe(1000);
    // Real Exit = 200 SOL + 495 JUP + 0 TOXIC = 695
    expect(body.totalRealExitValueUsd).toBe(695);
    expect(body.trappedToxicValueUsd).toBe(300);
    expect(body.toxicPositionsCount).toBe(1);
    expect(body.positions.find((p) => p.symbol === 'TOXIC')?.riskLevel).toBe('toxic');
  });

  it('returns historical SQLite snapshots & computed drift via GET /api/mri/:mint/history', async () => {
    const deps = createTrackedDeps();
    deps.store.recordMriSnapshot({
      mint: VALID_MINT,
      symbol: 'JUP',
      survivalScore: 90,
      verdict: 'CLEAR',
      liquidityUsd: 1_000_000,
      washScore: 10,
      referenceLoss1SolPct: 0.1,
      priceUsd: 0.5,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      hasPermanentDelegate: false,
      receiptSha256: 'h1',
      createdAt: '2026-12-04T19:00:00Z',
    });
    deps.store.recordMriSnapshot({
      mint: VALID_MINT,
      symbol: 'JUP',
      survivalScore: 78,
      verdict: 'CLEAR',
      liquidityUsd: 700_000,
      washScore: 18,
      referenceLoss1SolPct: 0.2,
      priceUsd: 0.48,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      hasPermanentDelegate: false,
      receiptSha256: 'h2',
      createdAt: '2026-12-04T20:00:00Z',
    });

    const app = createApp(deps);
    const res = await app.request(`/api/mri/${VALID_MINT}/history`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      attribution: string;
      snapshots: unknown[];
      latestDrift: { scoreDelta: number; liquidityDeltaPct: number };
      alerts: unknown[];
    };
    expect(body.attribution).toBe('Data by CoinGecko API');
    expect(body.snapshots).toHaveLength(2);
    expect(body.latestDrift.scoreDelta).toBe(-12);
    expect(body.latestDrift.liquidityDeltaPct).toBeCloseTo(-30, 1);
    expect(body.alerts.length).toBeGreaterThanOrEqual(2);
  });

  it('persists watchlist CRUD over HTTP (/api/watchlist) and serves alerts (/api/sentinel/alerts)', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const postRes = await app.request('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mint: VALID_MINT, symbol: 'JUP', name: 'Jupiter' }),
    });
    expect(postRes.status).toBe(201);

    const getRes = await app.request('/api/watchlist');
    const listBody = (await getRes.json()) as { items: Array<{ mint: string }> };
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]!.mint).toBe(VALID_MINT);

    const delRes = await app.request(`/api/watchlist/${VALID_MINT}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);

    const alertsRes = await app.request('/api/sentinel/alerts');
    expect(alertsRes.status).toBe(200);
    const alertsBody = (await alertsRes.json()) as { attribution: string; alerts: unknown[] };
    expect(alertsBody.attribution).toBe('Data by CoinGecko API');
    expect(Array.isArray(alertsBody.alerts)).toBe(true);
  });

  it('streams live SSE events from GET /api/sentinel/stream when SentinelBus publishes alerts', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const controller = new AbortController();
    const res = await app.request('/api/sentinel/stream', { signal: controller.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();

    // Read initial connected event
    const firstChunk = await reader.read();
    const firstText = decoder.decode(firstChunk.value);
    expect(firstText).toContain('event: connected');
    expect(firstText).toContain('Data by CoinGecko API');

    // Publish a live drift alert and confirm immediate streaming delivery
    deps.bus.publish({
      type: 'alert',
      payload: {
        id: 99,
        mint: VALID_MINT,
        symbol: 'JUP',
        alertType: 'LIQUIDITY_DRAIN',
        severity: 'critical',
        title: 'Liquidity drained 50%',
        detail: 'Test SSE drain alert',
        deltaValue: -50,
        createdAt: '2026-12-04T20:05:00Z',
      },
    });

    const secondChunk = await reader.read();
    const secondText = decoder.decode(secondChunk.value);
    expect(secondText).toContain('event: alert');
    expect(secondText).toContain('LIQUIDITY_DRAIN');

    controller.abort();
    await reader.cancel().catch(() => {});
  });
});

describe('@sonde/api — 5. Input Validation, Attribution & API Key Security', () => {
  it('rejects malformed Solana mint addresses cleanly with HTTP 400', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const res = await app.request('/api/mri/not-a-valid-solana-mint!!!');
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('Invalid Solana mint address');
  });

  it('validates roundtrip query bounds and swap prepare payload strictly', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const badQuote = await app.request('/api/quote/roundtrip?mint=123&sizeSol=1');
    expect(badQuote.status).toBe(400);

    const badSwap = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userPublicKey: 'bad', outputMint: 'bad', sizeSol: 1 }),
    });
    expect(badSwap.status).toBe(400);
  });

  it('returns CoinGecko attribution on short search without upstream calls and sets security headers', async () => {
    const deps = createTrackedDeps();
    const spy = vi.spyOn(deps.radarService, 'search');
    const app = createApp(deps);

    const res = await app.request('/api/search?q=a');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    const body = (await res.json()) as { attribution: string; items: unknown[] };
    expect(body.attribution).toBe('Data by CoinGecko API');
    expect(body.items).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it('resolves CoinGecko tiers securely with zero hardcoded API keys in default config', () => {
    const origKey = process.env.COINGECKO_API_KEY;
    const origTier = process.env.COINGECKO_API_TIER;
    try {
      Reflect.deleteProperty(process.env, 'COINGECKO_API_KEY');
      Reflect.deleteProperty(process.env, 'COINGECKO_API_TIER');
      const pubCfg = loadConfig();
      expect(pubCfg.coingeckoTier).toBe('public');
      expect(pubCfg.coingeckoApiKey).toBe('');

      process.env.COINGECKO_API_TIER = 'pro';
      process.env.COINGECKO_API_KEY = 'synthetic-test-key-not-real';
      const proCfg = loadConfig();
      expect(proCfg.coingeckoTier).toBe('pro');

      process.env.COINGECKO_API_TIER = 'demo';
      const demoCfg = loadConfig();
      expect(demoCfg.coingeckoTier).toBe('demo');
    } finally {
      if (origKey !== undefined) process.env.COINGECKO_API_KEY = origKey;
      else Reflect.deleteProperty(process.env, 'COINGECKO_API_KEY');
      if (origTier !== undefined) process.env.COINGECKO_API_TIER = origTier;
      else Reflect.deleteProperty(process.env, 'COINGECKO_API_TIER');
    }
  });
});

describe('@sonde/api — 6. V3 Production SPA Serving & Zero-500 SQLite Fallback', () => {
  it('serves unified static mobile SPA from mobileDistDir and returns JSON 404 for unknown /api routes', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonde-spa-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>SONDE SPA</body></html>');
      fs.mkdirSync(path.join(tmpDir, 'assets'));
      fs.writeFileSync(path.join(tmpDir, 'assets/app.js'), 'window.__sonde = true;');

      const deps = createTrackedDeps({ mobileDistDir: tmpDir });
      const app = createApp(deps);

      const rootRes = await app.request('/');
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers.get('content-type')).toContain('text/html');
      expect(await rootRes.text()).toContain('SONDE SPA');

      const assetRes = await app.request('/assets/app.js');
      expect(assetRes.status).toBe(200);
      expect(assetRes.headers.get('content-type')).toContain('javascript');

      const spaRoute = await app.request('/wallet/demo');
      expect(spaRoute.status).toBe(200);
      expect(await spaRoute.text()).toContain('SONDE SPA');

      const api404 = await app.request('/api/does-not-exist');
      expect(api404.status).toBe(404);
      const errJson = (await api404.json()) as { error: string };
      expect(errJson.error).toContain('API route not found');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('falls back cleanly to persisted SQLite radar_snapshots on CoinGecko 429 (zero 500 errors)', async () => {
    const deps = createTrackedDeps();
    deps.store.saveRadarSnapshot('trending', {
      tab: 'trending',
      generatedAt: '2026-12-04T22:00:00.000Z',
      attribution: 'Data by CoinGecko API',
      dataTier: 'public',
      solPriceUsd: 55.2,
      cacheStatus: 'live',
      items: [
        {
          pool: {
            poolAddress: 'PoolCached111',
            name: 'CACHED / SOL',
            dexId: 'raydium',
            dexName: 'Raydium',
            baseMint: VALID_MINT,
            baseSymbol: 'CACHED',
            baseName: 'Cached Token',
            baseImageUrl: null,
            quoteMint: 'So11111111111111111111111111111111111111112',
            quoteSymbol: 'SOL',
            priceUsd: 0.25,
            fdvUsd: 1_000_000,
            marketCapUsd: 1_000_000,
            reserveUsd: 150_000,
            volume24hUsd: 400_000,
            volume1hUsd: 20_000,
            priceChange5mPct: 1.1,
            priceChange1hPct: 3.4,
            priceChange6hPct: 5.0,
            priceChange24hPct: 12.5,
            buys24h: 400,
            sells24h: 310,
            buyers24h: 220,
            sellers24h: 190,
            poolCreatedAt: '2026-11-01T00:00:00Z',
            coingeckoCoinId: null,
          },
          turnover24h: 2.67,
          buyPressurePct: 56.3,
          poolAgeHours: 800,
          quickSignals: [],
        },
      ],
    });

    vi.spyOn(deps.coingecko, 'getTrendingPools').mockRejectedValue(
      new Error('CoinGecko API rate-limited (429)')
    );
    vi.spyOn(deps.coingecko, 'getSolPriceUsd').mockRejectedValue(
      new Error('CoinGecko API rate-limited (429)')
    );

    const app = createApp(deps);
    const res = await app.request('/api/radar?tab=trending');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      attribution: string;
      cacheStatus: string;
      cachedAt: string;
      items: Array<{ pool: { baseSymbol: string } }>;
    };
    expect(body.attribution).toBe('Data by CoinGecko API');
    expect(body.cacheStatus).toBe('cached_snapshot');
    expect(body.cachedAt).toBe('2026-12-04T22:00:00.000Z');
    expect(body.items[0]?.pool.baseSymbol).toBe('CACHED');
  });

  it('falls back cleanly to persisted SQLite mri_report_cache on CoinGecko 429', async () => {
    const deps = createTrackedDeps();
    deps.store.saveCachedMriReport(VALID_MINT, makeMockMriReport());

    vi.spyOn(deps.coingecko, 'getSolPriceUsd').mockRejectedValue(new Error('429'));
    vi.spyOn(deps.coingecko, 'getTokenWithPools').mockRejectedValue(new Error('429'));

    const app = createApp(deps);
    const res = await app.request(`/api/mri/${VALID_MINT}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      attribution: string;
      cacheStatus: string;
      cachedAt: string;
      survival: { score: number };
    };
    expect(body.attribution).toBe('Data by CoinGecko API');
    expect(body.cacheStatus).toBe('cached_snapshot');
    expect(body.cachedAt).toBe('2026-12-04T20:00:00.000Z');
    expect(body.survival.score).toBe(94);
  });

  it('prunes old SQLite snapshots and anomaly alerts automatically according to retention bounds', () => {
    const store = new SondeStore(':memory:', { maxSnapshotsPerMint: 3, maxTotalAlerts: 2 });
    try {
      for (let i = 0; i < 6; i++) {
        store.recordMriSnapshot({
          mint: VALID_MINT,
          symbol: 'JUP',
          survivalScore: 95 - i * 12, // triggers SCORE_DROP alerts repeatedly
          verdict: 'CAUTION',
          liquidityUsd: 500_000 - i * 80_000,
          washScore: 10 + i * 10,
          referenceLoss1SolPct: 0.2 + i,
          priceUsd: 0.5,
          mintAuthorityActive: false,
          freezeAuthorityActive: false,
          hasPermanentDelegate: false,
          receiptSha256: `hash-${i}`,
          createdAt: new Date(Date.parse('2026-12-04T20:00:00Z') + i * 60_000).toISOString(),
        });
      }
      expect(store.getMriHistory(VALID_MINT, 20)).toHaveLength(3);
      expect(store.listAlerts({ limit: 50 })).toHaveLength(2);
    } finally {
      store.close();
    }
  });

  it('normalizes OHLCV candles, raw trades, and nullable numerics strictly in coingeckoMappers', () => {
    expect(toNullableNum('')).toBeNull();
    expect(toNullableNum('12.5')).toBe(12.5);

    const candles = mapOhlcvList([
      [200, 1.1, 1.2, 1.0, 1.15, 5000],
      [100, 1.0, 1.1, 0.9, 1.05, 4000],
      [300], // malformed row filtered out
    ]);
    expect(candles).toHaveLength(2);
    expect(candles[0]!.timestamp).toBe(100);

    const trades = mapRawTrades([
      {
        attributes: {
          tx_hash: 'tx1',
          block_number: 10,
          block_timestamp: '2026-12-04T20:00:00Z',
          tx_from_address: 'WalletA',
          kind: 'buy',
          volume_in_usd: '125.5',
          price_to_in_usd: '0.25',
          is_anomalous: false,
        },
      },
      { attributes: { tx_hash: '', volume_in_usd: '0' } }, // invalid filtered out
    ]);
    expect(trades).toHaveLength(1);
    expect(trades[0]!.priceUsd).toBe(0.25);
  });
});

describe('@sonde/api — 7. V5 SRE Readiness, Request Correlation & Graceful Teardown', () => {
  it('returns 200 on GET /api/ready when healthy and 503 when shutting down', async () => {
    let shuttingDown = false;
    const deps = createTrackedDeps();
    deps.isShuttingDown = () => shuttingDown;
    const app = createApp(deps);

    const readyRes = await app.request('/api/ready');
    expect(readyRes.status).toBe(200);
    const readyBody = (await readyRes.json()) as {
      ready: boolean;
      sqliteWal: string;
      shuttingDown: boolean;
    };
    expect(readyBody.ready).toBe(true);
    expect(readyBody.sqliteWal).toBe('ok');
    expect(readyBody.shuttingDown).toBe(false);

    shuttingDown = true;
    const drainingRes = await app.request('/api/ready');
    expect(drainingRes.status).toBe(503);
    const drainingBody = (await drainingRes.json()) as { ready: boolean; shuttingDown: boolean };
    expect(drainingBody.ready).toBe(false);
    expect(drainingBody.shuttingDown).toBe(true);
  });

  it('echoes incoming X-Request-Id and generates one when omitted', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const echoed = await app.request('/api/ready', {
      headers: { 'X-Request-Id': 'req-custom-trace-123' },
    });
    expect(echoed.headers.get('X-Request-Id')).toBe('req-custom-trace-123');

    const generated = await app.request('/api/ready');
    const id = generated.headers.get('X-Request-Id');
    expect(id).toBeTruthy();
    expect(id!.length).toBeGreaterThanOrEqual(8);
  });

  it('closes registered SSE stream handles on bus.closeAll() and pings SQLite cleanly', () => {
    const deps = createTrackedDeps();
    expect(deps.store.ping()).toBe(true);

    let closedCount = 0;
    const unregister = deps.bus.registerStreamClose(() => {
      closedCount += 1;
    });
    expect(typeof unregister).toBe('function');

    deps.bus.closeAll();
    expect(closedCount).toBe(1);
    expect(deps.bus.subscriberCount()).toBe(0);
  });
});

describe('@sonde/api — 8. V6 Preflight simulateTransaction, Circuit Breaker & Backtest Endpoint', () => {
  it('opens CircuitBreaker after consecutive failures and resets on success', () => {
    const breaker = new CircuitBreaker('test-rpc', 3, 10_000);
    expect(breaker.snapshot().state).toBe('closed');
    breaker.recordFailure(1000);
    breaker.recordFailure(1100);
    expect(breaker.isOpen(1200)).toBe(false);
    breaker.recordFailure(1200);
    expect(breaker.isOpen(1300)).toBe(true);
    expect(() => breaker.assertCanRequest(1300)).toThrow(/circuit breaker open/);
    expect(breaker.isOpen(12_000)).toBe(false);
    breaker.recordSuccess();
    expect(breaker.snapshot().state).toBe('closed');
  });

  it('builds a valid Solana legacy wire tx and runs TxPreflightClient simulateTransaction', async () => {
    const txBase64 = buildMintAccountPreflightTxBase64(VALID_WALLET, VALID_MINT);
    expect(txBase64).toBeTruthy();
    expect(Buffer.from(txBase64!, 'base64').length).toBeGreaterThan(150);

    const deps = createTrackedDeps();
    vi.spyOn(deps.jupiter, 'getQuote').mockRejectedValue(new Error('No route'));
    vi.spyOn(deps.solanaRpc, 'simulateTransactionBase64').mockResolvedValue({
      slot: 477_874_437,
      err: null,
      logs: ['Program ComputeBudget111111111111111111111111111111 invoke [1]', 'Program ComputeBudget111111111111111111111111111111 success'],
      unitsConsumed: 150,
    });

    const preflight = await deps.txPreflight.simulateTokenPreflight({ mint: VALID_MINT });
    expect(preflight.executed).toBe(true);
    expect(preflight.mode).toBe('rpc_mint_preflight');
    expect(preflight.rpcSlot).toBe(477_874_437);
    expect(preflight.unitsConsumed).toBe(150);
    expect(preflight.programError).toBeNull();
  });

  it('marks SQLite WAL fallback responses with stale: true and serves GET /api/benchmark/mainnet', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonde-bench-'));
    try {
      const benchFile = path.join(tmpDir, 'mainnet-backtest.json');
      fs.writeFileSync(
        benchFile,
        JSON.stringify({
          generatedAt: '2026-12-05T18:00:00Z',
          totalMintsEvaluated: 50,
          medianSeparationPts: 32.5,
        })
      );

      const deps = createTrackedDeps({ backtestDataPath: benchFile });
      deps.store.saveCachedMriReport(VALID_MINT, makeMockMriReport());
      vi.spyOn(deps.coingecko, 'getSolPriceUsd').mockRejectedValue(new Error('429'));
      vi.spyOn(deps.coingecko, 'getTokenWithPools').mockRejectedValue(new Error('429'));

      const app = createApp(deps);
      const mriRes = await app.request(`/api/mri/${VALID_MINT}`);
      expect(mriRes.status).toBe(200);
      const mriBody = (await mriRes.json()) as { stale: boolean; cacheStatus: string };
      expect(mriBody.stale).toBe(true);
      expect(mriBody.cacheStatus).toBe('cached_snapshot');

      const benchRes = await app.request('/api/benchmark/mainnet');
      expect(benchRes.status).toBe(200);
      const benchBody = (await benchRes.json()) as {
        attribution: string;
        totalMintsEvaluated: number;
      };
      expect(benchBody.attribution).toBe('Data by CoinGecko API');
      expect(benchBody.totalMintsEvaluated).toBe(50);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('@sonde/api — 9. V7 BoundedLruCache, SQLite Migrations/FTS5/Pruning & OpenAPI 3.1', () => {
  it('enforces maxEntries LRU eviction, TTL expiry, and observability metrics on BoundedLruCache', () => {
    const lru = new BoundedLruCache<string, number>(2, 5_000);
    lru.set('a', 1, 5_000, 1000);
    lru.set('b', 2, 5_000, 1000);
    expect(lru.get('a', 1200)).toBe(1); // promotes 'a', 'b' is oldest
    lru.set('c', 3, 5_000, 1300); // evicts 'b'
    expect(lru.get('b', 1400)).toBeUndefined();
    expect(lru.get('a', 1400)).toBe(1);
    expect(lru.get('c', 7000)).toBeUndefined(); // TTL expired

    const m = lru.metrics();
    expect(m.maxEntries).toBe(2);
    expect(m.evictions).toBe(1);
    expect(m.hits).toBe(2);
    expect(m.misses).toBe(2);
    expect(m.hitRatePct).toBe(50);
  });

  it('tracks schema_migrations, indexes snapshots/alerts in SQLite FTS5, and prunes expired rows cleanly', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    deps.store.recordMriSnapshot({
      mint: VALID_MINT,
      symbol: 'PYUSD',
      survivalScore: 15,
      verdict: 'CRITICAL',
      liquidityUsd: 100_000,
      washScore: 12,
      referenceLoss1SolPct: 0.05,
      priceUsd: 1.0,
      mintAuthorityActive: true,
      freezeAuthorityActive: true,
      hasPermanentDelegate: true,
      receiptSha256: 'hash-old',
      createdAt: '2020-01-01T00:00:00.000Z', // expired row for pruning
    });
    deps.store.recordMriSnapshot({
      mint: VALID_MINT,
      symbol: 'JUP',
      survivalScore: 88,
      verdict: 'CLEAR',
      liquidityUsd: 2_000_000,
      washScore: 14,
      referenceLoss1SolPct: 0.1,
      priceUsd: 0.85,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      hasPermanentDelegate: false,
      receiptSha256: 'hash-fresh',
      createdAt: new Date().toISOString(),
    });

    const statsBefore = deps.store.getStats();
    expect(statsBefore.schemaVersion).toBe(2);
    expect(statsBefore.ftsRows).toBeGreaterThanOrEqual(2);

    const searchRes = await app.request('/api/sentinel/search?q=PYUSD');
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      engine: string;
      attribution: string;
      hits: Array<{ symbol: string }>;
    };
    expect(searchBody.engine).toBe('sqlite-fts5');
    expect(searchBody.attribution).toBe('Data by CoinGecko API');
    expect(searchBody.hits.some((h) => h.symbol === 'PYUSD')).toBe(true);

    const pruned = deps.store.pruneOldSnapshots({ maxAgeDays: 30 });
    expect(pruned.deletedSnapshots).toBe(1);
    expect(deps.store.searchHistoryFts('PYUSD')).toHaveLength(0);
    expect(deps.store.searchHistoryFts('JUP').length).toBeGreaterThanOrEqual(1);
  });

  it('serves OpenAPI 3.1 contract at GET /api/openapi.json and exposes cache metrics on GET /api/ready', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    const specRes = await app.request('/api/openapi.json');
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.paths['/api/mri/{mint}']).toBeDefined();
    expect(spec.paths['/api/sentinel/search']).toBeDefined();
    expect(spec.paths['/api/benchmark/mainnet']).toBeDefined();

    const readyRes = await app.request('/api/ready');
    expect(readyRes.status).toBe(200);
    const readyBody = (await readyRes.json()) as {
      schemaVersion: number;
      caches: {
        swr: { maxEntries: number };
        coingeckoPools: { maxEntries: number };
        solanaMints: { maxEntries: number };
        radarRetries: { maxEntries: number };
      };
    };
    expect(readyBody.schemaVersion).toBe(2);
    expect(readyBody.caches.swr.maxEntries).toBeGreaterThan(0);
    expect(readyBody.caches.coingeckoPools.maxEntries).toBe(250);
    expect(readyBody.caches.solanaMints.maxEntries).toBe(300);
    expect(readyBody.caches.radarRetries.maxEntries).toBe(32);
  });
});

describe('@sonde/api — 10. V9 Cryptographically Bound SwapGuardEnvelope & Preflight Scope', () => {
  const sampleBuyQuote = {
    inputMint: 'So11111111111111111111111111111111111111112',
    inAmount: '1000000000',
    outputMint: VALID_MINT,
    outAmount: '5000000000',
    otherAmountThreshold: '4925000000',
    swapMode: 'ExactIn',
    slippageBps: 150,
    priceImpactPct: '0.001',
    routePlan: [{ swapInfo: { ammKey: 'Amm1', label: 'Raydium' }, percent: 100 }],
  };

  it('hard-blocks expired quote (409), route mismatch (409), BLOCK verdict (403), and upstream errors (503)', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    vi.spyOn(deps.coingecko, 'getSolPriceUsd').mockResolvedValue(60);

    // 1. Register an already-expired quote -> 409 QUOTE_EXPIRED
    const expiredRecord = deps.swapGuardService.registerBoundQuote({
      mint: VALID_MINT,
      sizeSol: 1,
      slippageBps: 150,
      buyQuote: sampleBuyQuote,
      analysis: {
        available: true,
        solPriceUsd: 60,
        points: [],
        referenceLoss1SolPct: 0.2,
        maxSafeSizeSol2Pct: 25,
        maxSafeSizeSol5Pct: 25,
        isUnsellableTrap: false,
        hasAsymmetricExitTrap: false,
        evidenceStatus: 'verified',
        verdict: 'clean',
      },
      nowMs: Date.now() - 60_000,
    });

    const expRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: expiredRecord.quoteId,
        expectedRouteFingerprint: expiredRecord.routeFingerprint,
      }),
    });
    expect(expRes.status).toBe(409);
    expect(((await expRes.json()) as { code: string }).code).toBe('QUOTE_EXPIRED');

    // 2. Register a fresh quote but tamper expectedRouteFingerprint -> 409 ROUTE_MISMATCH
    const freshRecord = deps.swapGuardService.registerBoundQuote({
      mint: VALID_MINT,
      sizeSol: 1,
      slippageBps: 150,
      buyQuote: sampleBuyQuote,
      analysis: {
        available: true,
        solPriceUsd: 60,
        points: [],
        referenceLoss1SolPct: 0.2,
        maxSafeSizeSol2Pct: 25,
        maxSafeSizeSol5Pct: 25,
        isUnsellableTrap: false,
        hasAsymmetricExitTrap: false,
        evidenceStatus: 'verified',
        verdict: 'clean',
      },
    });
    const mismatchRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: freshRecord.quoteId,
        expectedRouteFingerprint: '0'.repeat(64),
      }),
    });
    expect(mismatchRes.status).toBe(409);
    expect(((await mismatchRes.json()) as { code: string }).code).toBe('ROUTE_MISMATCH');

    // 2b. Omitted routeFingerprint or tampered sizeSol/slippageBps on bound quote -> 409 ROUTE_MISMATCH
    const missingFpRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: freshRecord.quoteId,
      }),
    });
    expect(missingFpRes.status).toBe(409);
    expect(((await missingFpRes.json()) as { code: string }).code).toBe('ROUTE_MISMATCH');

    const tamperedSizeRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 2,
        slippageBps: 150,
        quoteId: freshRecord.quoteId,
        expectedRouteFingerprint: freshRecord.routeFingerprint,
      }),
    });
    expect(tamperedSizeRes.status).toBe(409);
    expect(((await tamperedSizeRes.json()) as { code: string }).code).toBe('ROUTE_MISMATCH');

    // 3. BLOCK exit verdict (unsellable trap) -> 403 GUARDRAIL_BLOCKED
    const blockedRecord = deps.swapGuardService.registerBoundQuote({
      mint: VALID_MINT,
      sizeSol: 1,
      slippageBps: 150,
      buyQuote: sampleBuyQuote,
      analysis: {
        available: true,
        solPriceUsd: 60,
        points: [],
        referenceLoss1SolPct: null,
        maxSafeSizeSol2Pct: null,
        maxSafeSizeSol5Pct: null,
        isUnsellableTrap: true,
        hasAsymmetricExitTrap: false,
        evidenceStatus: 'verified',
        verdict: 'unsellable',
      },
    });
    const blockRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: blockedRecord.quoteId,
        expectedRouteFingerprint: blockedRecord.routeFingerprint,
      }),
    });
    expect(blockRes.status).toBe(403);
    expect(((await blockRes.json()) as { code: string }).code).toBe('GUARDRAIL_BLOCKED');

    // 4. Upstream exit evidence failure -> 503 EXIT_EVIDENCE_UNAVAILABLE
    const unavailRecord = deps.swapGuardService.registerBoundQuote({
      mint: VALID_MINT,
      sizeSol: 1,
      slippageBps: 150,
      buyQuote: sampleBuyQuote,
      analysis: {
        available: false,
        solPriceUsd: 60,
        points: [],
        referenceLoss1SolPct: null,
        maxSafeSizeSol2Pct: null,
        maxSafeSizeSol5Pct: null,
        isUnsellableTrap: false,
        hasAsymmetricExitTrap: false,
        evidenceStatus: 'upstream_error',
        verdict: 'evidence_unavailable',
      },
    });
    const unavailRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: unavailRecord.quoteId,
        expectedRouteFingerprint: unavailRecord.routeFingerprint,
      }),
    });
    expect(unavailRes.status).toBe(503);
    expect(((await unavailRes.json()) as { code: string }).code).toBe('EXIT_EVIDENCE_UNAVAILABLE');
  });

  it('produces cryptographically bound SwapGuardEnvelope on clean exact-byte simulateTransaction', async () => {
    const deps = createTrackedDeps();
    const app = createApp(deps);

    vi.spyOn(deps.coingecko, 'getSolPriceUsd').mockResolvedValue(60);
    const inspectSpy = vi.spyOn(deps.solanaRpc, 'inspectMintAccount').mockResolvedValue({
      verified: true,
      slot: 478_700_000,
      rpcEndpointLabel: 'mainnet-rpc',
      programId: SPL_TOKEN_PROGRAM_ID,
      tokenStandard: 'spl-token',
      decimals: 6,
      supplyRaw: '1000000000',
      isInitialized: true,
      mintAuthority: null,
      freezeAuthority: null,
      token2022Extensions: emptyToken2022Extensions(),
      error: null,
    });
    const fakeTxBase64 = Buffer.from('verified-solana-versioned-tx-bytes').toString('base64');
    vi.spyOn(deps.jupiter, 'buildUnsignedSwapFromQuote').mockResolvedValue({
      swapTransaction: fakeTxBase64,
      lastValidBlockHeight: 350_000_000,
      prioritizationFeeLamports: 1000,
      quoteResponse: sampleBuyQuote,
    });
    const simSpy = vi.spyOn(deps.solanaRpc, 'simulateTransactionBase64').mockResolvedValue({
      slot: 478_700_001,
      err: null,
      logs: ['Program JUP6... success'],
      unitsConsumed: 42_100,
    });

    const freshRecord = deps.swapGuardService.registerBoundQuote({
      mint: VALID_MINT,
      sizeSol: 1,
      slippageBps: 150,
      buyQuote: sampleBuyQuote,
      analysis: {
        available: true,
        solPriceUsd: 60,
        points: [],
        referenceLoss1SolPct: 0.15,
        maxSafeSizeSol2Pct: 25,
        maxSafeSizeSol5Pct: 25,
        isUnsellableTrap: false,
        hasAsymmetricExitTrap: false,
        evidenceStatus: 'verified',
        verdict: 'clean',
      },
    });

    const okRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: freshRecord.quoteId,
        expectedRouteFingerprint: freshRecord.routeFingerprint,
      }),
    });
    expect(okRes.status).toBe(200);
    // Must bypass custody cache on signing path and simulate exact bytes with ORIGINAL blockhash!
    expect(inspectSpy).toHaveBeenCalledWith(VALID_MINT, { bypassCache: true });
    expect(simSpy).toHaveBeenCalledWith(fakeTxBase64, { replaceRecentBlockhash: false });
    const body = (await okRes.json()) as {
      unsignedTransactionBase64: string;
      guardEnvelope: {
        txMessageHash: string;
        routeFingerprint: string;
        preflightVerified: boolean;
        envelopeHash: string;
      };
    };
    expect(body.unsignedTransactionBase64).toBe(fakeTxBase64);
    expect(body.guardEnvelope.routeFingerprint).toBe(freshRecord.routeFingerprint);
    expect(body.guardEnvelope.preflightVerified).toBe(true);
    expect(body.guardEnvelope.txMessageHash).toHaveLength(64);
    expect(body.guardEnvelope.envelopeHash).toHaveLength(64);

    // Must hard-block AccountNotFound / InsufficientFunds (never map to ok for wallet signing!)
    simSpy.mockResolvedValueOnce({
      slot: 478_700_002,
      err: 'AccountNotFound',
      logs: [],
      unitsConsumed: 0,
    });
    const unfundedRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: freshRecord.quoteId,
        expectedRouteFingerprint: freshRecord.routeFingerprint,
      }),
    });
    expect(unfundedRes.status).toBe(403);
    expect(((await unfundedRes.json()) as { code: string }).code).toBe('PREFLIGHT_REVERTED');

    // Must hard-block missing `err` field (never normalize undefined -> null!)
    simSpy.mockResolvedValueOnce({
      slot: 478_700_003,
      err: null,
      errFieldPresent: false,
      logs: [],
      unitsConsumed: 1000,
    });
    const missingErrRes = await app.request('/api/swap/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userPublicKey: VALID_WALLET,
        outputMint: VALID_MINT,
        sizeSol: 1,
        slippageBps: 150,
        quoteId: freshRecord.quoteId,
        expectedRouteFingerprint: freshRecord.routeFingerprint,
      }),
    });
    expect(missingErrRes.status).toBe(403);
    expect(((await missingErrRes.json()) as { code: string }).code).toBe('PREFLIGHT_REVERTED');
  });
});
