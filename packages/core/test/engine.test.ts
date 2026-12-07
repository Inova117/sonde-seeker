import { describe, expect, it } from 'vitest';
import {
  SPL_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  aggregateWalletPortfolioMri,
  analyzeForensics,
  analyzeLiquidityMicrostructure,
  analyzeRoundTripCurve,
  analyzeWashIndex,
  classifyTokenStandard,
  classifyWalletPositionRisk,
  computeMriDrift,
  computeSurvivalScore,
  emptyToken2022Extensions,
  estimateFrictionBpsForSize,
  evaluateGuardrailPolicy,
  parseRawSplMintAccount,
  parseToken2022Extensions,
  type MriSnapshotRecord,
  type OhlcvCandle,
  type PoolSummary,
  type PoolTrade,
  type RoundTripProbeInput,
  type SolanaMintOnChainState,
  type TokenMetadata,
  type TokenMriReport,
  type WalletPositionMri,
} from '../src/index.js';

function makeOrganicTrades(count = 60): PoolTrade[] {
  const sizes = [12, 37, 85, 190, 420, 880, 1650, 3900, 7400, 15200];
  const baseMs = Date.parse('2026-12-04T20:00:00Z');
  return Array.from({ length: count }, (_, i) => ({
    txHash: `tx-org-${i}`,
    blockNumber: 477_600_000 + i,
    timestamp: new Date(baseMs + i * ((i % 7) * 11_000 + 4_000)).toISOString(),
    traderAddress: `WalletOrganic${i}`,
    kind: i % 3 === 0 ? 'sell' : 'buy',
    volumeUsd: sizes[i % sizes.length]!,
    priceUsd: 0.42 + (i % 5) * 0.002,
    isAnomalous: false,
  }));
}

function makeWashBotTrades(count = 60): PoolTrade[] {
  const baseMs = Date.parse('2026-12-04T20:00:00Z');
  return Array.from({ length: count }, (_, i) => ({
    txHash: `tx-bot-${i}`,
    blockNumber: 477_600_000 + i,
    timestamp: new Date(baseMs + i * 5_000).toISOString(),
    traderAddress: `BotWallet${i % 3}`,
    kind: i % 2 === 0 ? 'buy' : 'sell',
    volumeUsd: 145 + (i % 2) * 3,
    priceUsd: 0.001,
    isAnomalous: i % 5 === 0,
  }));
}

function makePool(overrides: Partial<PoolSummary> = {}): PoolSummary {
  return {
    poolAddress: 'PoolPrimary111',
    name: 'TEST / SOL',
    dexId: 'raydium',
    dexName: 'Raydium',
    baseMint: 'MintTest111',
    baseSymbol: 'TEST',
    baseName: 'Test Token',
    baseImageUrl: null,
    quoteMint: 'So11111111111111111111111111111111111111112',
    quoteSymbol: 'SOL',
    priceUsd: 0.5,
    fdvUsd: 5_000_000,
    marketCapUsd: 5_000_000,
    reserveUsd: 500_000,
    volume24hUsd: 800_000,
    volume1hUsd: 40_000,
    priceChange5mPct: 0.4,
    priceChange1hPct: 1.8,
    priceChange6hPct: 4.1,
    priceChange24hPct: 9.2,
    buys24h: 1200,
    sells24h: 950,
    buyers24h: 700,
    sellers24h: 580,
    poolCreatedAt: '2026-06-01T00:00:00Z',
    coingeckoCoinId: 'test-token',
    ...overrides,
  };
}

function makeTokenMeta(overrides: Partial<TokenMetadata> = {}): TokenMetadata {
  return {
    mint: 'MintTest111',
    name: 'Test Token',
    symbol: 'TEST',
    decimals: 6,
    imageUrl: null,
    coingeckoCoinId: 'test-token',
    description: null,
    websites: [],
    twitterHandle: null,
    telegramHandle: null,
    priceUsd: 0.5,
    fdvUsd: 5_000_000,
    marketCapUsd: 5_000_000,
    totalReserveUsd: 500_000,
    volume24hUsd: 800_000,
    gtScore: 82,
    gtVerified: true,
    holdersCount: 14_500,
    top10HolderPct: 24.5,
    holders11To20Pct: 9.2,
    holders21To40Pct: 11.4,
    holdersRestPct: 54.9,
    developerAddress: null,
    developerHoldingPct: 0.8,
    indexerMintAuthority: null,
    indexerFreezeAuthority: null,
    indexerIsHoneypot: 'no',
    ...overrides,
  };
}

function makeOnChainState(overrides: Partial<SolanaMintOnChainState> = {}): SolanaMintOnChainState {
  return {
    verified: true,
    slot: 477_600_123,
    rpcEndpointLabel: 'mainnet-beta',
    programId: SPL_TOKEN_PROGRAM_ID,
    tokenStandard: 'spl-token',
    decimals: 6,
    supplyRaw: '10000000000000',
    isInitialized: true,
    mintAuthority: null,
    freezeAuthority: null,
    token2022Extensions: emptyToken2022Extensions(),
    error: null,
    ...overrides,
  };
}

function makeProbe(sizeSol: number, lossPct: number, overrides: Partial<RoundTripProbeInput> = {}): RoundTripProbeInput {
  const lamportsIn = Math.round(sizeSol * 1_000_000_000);
  const sellOutLamports = Math.round(lamportsIn * (1 - lossPct / 100));
  return {
    sizeSol,
    sizeUsd: sizeSol * 60,
    lamportsIn,
    buySuccess: true,
    buyOutAmountRaw: '1000000',
    buyPriceImpactPct: lossPct * 0.45,
    buyRouteLabels: ['Raydium'],
    sellSuccess: true,
    sellOutLamports,
    sellPriceImpactPct: lossPct * 0.45,
    sellRouteLabels: ['Raydium'],
    error: null,
    ...overrides,
  };
}

function makeReport(overrides: Partial<TokenMriReport> = {}): TokenMriReport {
  const washIndex = analyzeWashIndex(makeOrganicTrades(40));
  const liquidity = analyzeLiquidityMicrostructure(
    [makePool()],
    [
      { timestamp: 1, open: 1, high: 1.01, low: 0.99, close: 1.005, volumeUsd: 100_000 },
      { timestamp: 2, open: 1.005, high: 1.01, low: 0.995, close: 1.0, volumeUsd: 100_000 },
      { timestamp: 3, open: 1.0, high: 1.008, low: 0.992, close: 1.002, volumeUsd: 100_000 },
    ],
    '15m'
  );
  const onChain = makeOnChainState();
  const token = makeTokenMeta();
  const forensics = analyzeForensics(onChain, token);
  const roundTrip = analyzeRoundTripCurve(
    [makeProbe(0.25, 0.3), makeProbe(1, 0.6), makeProbe(5, 2.2), makeProbe(25, 7.8)],
    60
  );
  const survival = computeSurvivalScore({ roundTrip, forensics, washIndex, liquidity });
  return {
    mint: 'MintTest111',
    generatedAt: '2026-12-04T20:00:00Z',
    attribution: 'Data by CoinGecko API',
    dataTier: 'public',
    solPriceUsd: 60,
    token,
    primaryPool: makePool(),
    pools: [makePool()],
    onChain,
    ohlcv: { timeframe: '15m', candles: [] },
    recentTrades: [],
    washIndex,
    liquidity,
    forensics,
    roundTrip,
    survival,
    receiptSha256: 'abc123',
    timingsMs: { total: 500, coingecko: 200, solanaRpc: 100, jupiter: 200 },
    ...overrides,
  };
}

describe('@sonde/core — 1. Wash-Trade & Trade-Tape Entropy Forensics', () => {
  it('classifies organic retail flow cleanly with high entropy & unique wallets', () => {
    const res = analyzeWashIndex(makeOrganicTrades(60));
    expect(res.classification).toBe('organic');
    expect(res.washScore).toBeLessThan(20);
    expect(res.uniqueTraderRatio).toBe(1);
    expect(res.sizeEntropyNormalized).toBeGreaterThan(0.8);
  });

  it('catches severe wash-trading bot rings with low entropy & ping-pong loops', () => {
    const res = analyzeWashIndex(makeWashBotTrades(60));
    expect(res.classification).toBe('severe_wash_suspected');
    expect(res.washScore).toBeGreaterThanOrEqual(75);
    expect(res.uniqueTraderRatio).toBeLessThan(0.1);
    expect(res.pingPongVolumeShare).toBeGreaterThan(0.9);
  });

  it('returns insufficient_data cleanly when tape has fewer than 5 valid trades', () => {
    const empty = analyzeWashIndex([]);
    expect(empty.classification).toBe('insufficient_data');
    expect(empty.washScore).toBe(0);

    const tiny = analyzeWashIndex(makeOrganicTrades(4));
    expect(tiny.classification).toBe('insufficient_data');
    expect(tiny.sampleSize).toBe(4);
  });

  it('filters out NaN, zero, negative volumes and empty trader addresses safely', () => {
    const dirty: PoolTrade[] = [
      ...makeOrganicTrades(10),
      { txHash: 'bad1', blockNumber: 1, timestamp: '', traderAddress: 'A', kind: 'buy', volumeUsd: Number.NaN, priceUsd: 1, isAnomalous: false },
      { txHash: 'bad2', blockNumber: 2, timestamp: '', traderAddress: 'B', kind: 'sell', volumeUsd: -50, priceUsd: 1, isAnomalous: false },
      { txHash: 'bad3', blockNumber: 3, timestamp: '', traderAddress: '', kind: 'buy', volumeUsd: 100, priceUsd: 1, isAnomalous: false },
    ];
    const res = analyzeWashIndex(dirty);
    expect(res.sampleSize).toBe(10);
    expect(Number.isFinite(res.washScore)).toBe(true);
  });

  it('yields zero size entropy when every single trade falls in the exact same USD bucket', () => {
    const uniformSize: PoolTrade[] = Array.from({ length: 20 }, (_, i) => ({
      txHash: `u-${i}`,
      blockNumber: i,
      timestamp: new Date(1700000000000 + i * 1000).toISOString(),
      traderAddress: `W${i}`,
      kind: 'buy',
      volumeUsd: 55, // all inside [50..100) bucket
      priceUsd: 1,
      isAnomalous: false,
    }));
    const res = analyzeWashIndex(uniformSize);
    expect(res.sizeEntropyNormalized).toBe(0);
    expect(res.burstinessIndex).toBe(-1); // exact periodic 1s spacing -> B = -1
  });

  it('distinguishes asymmetric buy/sell wallets (<72% symmetry) from true ping-pong wash wallets', () => {
    const baseMs = Date.parse('2026-12-04T20:00:00Z');
    const asym: PoolTrade[] = Array.from({ length: 10 }, (_, i) => ({
      txHash: `a-${i}`,
      blockNumber: i,
      timestamp: new Date(baseMs + i * 12_000).toISOString(),
      traderAddress: 'SingleWhale',
      kind: i === 0 ? 'sell' : 'buy',
      volumeUsd: i === 0 ? 10 : 100, // 10 vs 900 -> symmetry 1.1% (< 72%)
      priceUsd: 1,
      isAnomalous: false,
    }));
    const res = analyzeWashIndex(asym);
    expect(res.pingPongWalletRatio).toBe(0);
    expect(res.pingPongVolumeShare).toBe(0);
  });

  it('penalizes CoinGecko anomalous trade flags appropriately', () => {
    const clean = analyzeWashIndex(makeOrganicTrades(30));
    const anomalous = analyzeWashIndex(
      makeOrganicTrades(30).map((t) => ({ ...t, isAnomalous: true }))
    );
    expect(anomalous.anomalousTradeRatio).toBe(1);
    expect(anomalous.washScore).toBeGreaterThan(clean.washScore);
  });
});

describe('@sonde/core — 2. Liquidity Microstructure (HHI, Parkinson, Amihud)', () => {
  it('computes exact multi-pool HHI across equal and skewed pools', () => {
    const equal4 = [1, 2, 3, 4].map((i) => makePool({ poolAddress: `P${i}`, reserveUsd: 100_000 }));
    const resEqual = analyzeLiquidityMicrostructure(equal4, [], '15m');
    expect(resEqual.poolConcentrationHhi).toBeCloseTo(0.25, 4);
    expect(resEqual.primaryPoolSharePct).toBeCloseTo(25, 2);

    const mono = [makePool({ reserveUsd: 250_000 })];
    const resMono = analyzeLiquidityMicrostructure(mono, [], '15m');
    expect(resMono.poolConcentrationHhi).toBe(1);
  });

  it('handles zero liquidity and empty pool arrays without NaN or division by zero', () => {
    const res = analyzeLiquidityMicrostructure([], [], '15m');
    expect(res.totalLiquidityUsd).toBe(0);
    expect(res.turnoverRatio24h).toBe(0);
    expect(res.parkinsonVolatilityPct).toBeNull();
    expect(res.amihudBpsPer1kUsd).toBeNull();
    expect(res.poolAgeHours).toBeNull();
  });

  it('maintains numerical stability on flat (H === L) candles and zero-volume candles', () => {
    const flatCandles: OhlcvCandle[] = [
      { timestamp: 1, open: 1, high: 1, low: 1, close: 1, volumeUsd: 0 },
      { timestamp: 2, open: 1, high: 1, low: 1, close: 1, volumeUsd: 0 },
      { timestamp: 3, open: 1, high: 1, low: 1, close: 1, volumeUsd: 0 },
    ];
    const res = analyzeLiquidityMicrostructure([makePool()], flatCandles, '1h');
    expect(res.parkinsonVolatilityPct).toBe(0);
    expect(res.parkinsonAnnualizedPct).toBe(0);
    expect(res.amihudBpsPer1kUsd).toBeNull(); // filtered out zero-volume candles
  });

  it('scales annualized Parkinson volatility correctly across 5m, 15m, and 1h timeframes', () => {
    const candles: OhlcvCandle[] = [
      { timestamp: 1, open: 1, high: 1.05, low: 0.95, close: 1.01, volumeUsd: 10_000 },
      { timestamp: 2, open: 1.01, high: 1.06, low: 0.96, close: 1.0, volumeUsd: 12_000 },
      { timestamp: 3, open: 1.0, high: 1.04, low: 0.96, close: 1.02, volumeUsd: 15_000 },
    ];
    const v5 = analyzeLiquidityMicrostructure([makePool()], candles, '5m');
    const v15 = analyzeLiquidityMicrostructure([makePool()], candles, '15m');
    const v1h = analyzeLiquidityMicrostructure([makePool()], candles, '1h');
    expect(v5.parkinsonAnnualizedPct!).toBeGreaterThan(v15.parkinsonAnnualizedPct!);
    expect(v15.parkinsonAnnualizedPct!).toBeGreaterThan(v1h.parkinsonAnnualizedPct!);
  });

  it('computes Amihud illiquidity higher for thin-volume jumps than deep-volume stability', () => {
    const thin: OhlcvCandle[] = [
      { timestamp: 1, open: 1, high: 1.1, low: 0.9, close: 1.08, volumeUsd: 500 },
      { timestamp: 2, open: 1.08, high: 1.15, low: 1.0, close: 1.01, volumeUsd: 400 },
      { timestamp: 3, open: 1.01, high: 1.12, low: 0.95, close: 1.1, volumeUsd: 600 },
    ];
    const deep: OhlcvCandle[] = [
      { timestamp: 1, open: 1, high: 1.005, low: 0.995, close: 1.001, volumeUsd: 500_000 },
      { timestamp: 2, open: 1.001, high: 1.004, low: 0.998, close: 1.0, volumeUsd: 400_000 },
      { timestamp: 3, open: 1.0, high: 1.003, low: 0.997, close: 1.002, volumeUsd: 600_000 },
    ];
    const thinRes = analyzeLiquidityMicrostructure([makePool()], thin, '15m');
    const deepRes = analyzeLiquidityMicrostructure([makePool()], deep, '15m');
    expect(thinRes.amihudBpsPer1kUsd!).toBeGreaterThan(deepRes.amihudBpsPer1kUsd! * 100);
  });
});

describe('@sonde/core — 3. On-Chain Custody & Token-2022 Forensics', () => {
  it('classifies SPL Token, Token-2022, and unknown program IDs accurately', () => {
    expect(classifyTokenStandard(SPL_TOKEN_PROGRAM_ID)).toBe('spl-token');
    expect(classifyTokenStandard(TOKEN_2022_PROGRAM_ID)).toBe('token-2022');
    expect(classifyTokenStandard('RandomProgram111')).toBe('unknown');
    expect(classifyTokenStandard(null)).toBe('unknown');
  });

  it('parses 100% Token-2022 transferFeeConfig (10,000 bps), permanentDelegate, nonTransferable, and frozen defaultAccountState', () => {
    const ext = parseToken2022Extensions([
      { extension: 'transferFeeConfig', state: { newerTransferFee: { transferFeeBasisPoints: 10000, maximumFee: '999999999' } } },
      { extension: 'permanentDelegate', state: { delegate: 'SeizerWallet111' } },
      { extension: 'nonTransferable', state: {} },
      { extension: 'defaultAccountState', state: { state: 'Frozen' } },
    ]);
    expect(ext.hasTransferFee).toBe(true);
    expect(ext.transferFeeBps).toBe(10000);
    expect(ext.hasPermanentDelegate).toBe(true);
    expect(ext.permanentDelegateAddress).toBe('SeizerWallet111');
    expect(ext.isNonTransferable).toBe(true);
    expect(ext.defaultAccountStateFrozen).toBe(true);
    expect(ext.rawExtensionNames).toHaveLength(4);
  });

  it('handles malformed or non-array Token-2022 extension payloads defensively', () => {
    expect(parseToken2022Extensions(null).hasTransferFee).toBe(false);
    expect(parseToken2022Extensions('invalid').hasPermanentDelegate).toBe(false);
    expect(parseToken2022Extensions([null, {}, { extension: 123 }]).rawExtensionNames).toEqual([]);
  });

  it('detects both mint and freeze authority discrepancies between Solana RPC and indexer', () => {
    const onChain = makeOnChainState({
      mintAuthority: 'Minter111',
      freezeAuthority: 'Freezer111',
    });
    const token = makeTokenMeta({ indexerMintAuthority: null, indexerFreezeAuthority: null });
    const f = analyzeForensics(onChain, token);
    expect(f.mintAuthorityActive).toBe(true);
    expect(f.freezeAuthorityActive).toBe(true);
    expect(f.sourceDiscrepancyDetected).toBe(true);
    expect(f.discrepancyDetails).toContain('Mint authority mismatch');
    expect(f.discrepancyDetails).toContain('Freeze authority mismatch');
  });

  it('falls back cleanly to indexer authorities when RPC verification is unavailable', () => {
    const unverified = makeOnChainState({ verified: false, mintAuthority: null, freezeAuthority: null });
    const token = makeTokenMeta({ indexerMintAuthority: 'IndexerMinter', indexerFreezeAuthority: null });
    const f = analyzeForensics(unverified, token);
    expect(f.rpcVerified).toBe(false);
    expect(f.mintAuthorityActive).toBe(true);
    expect(f.freezeAuthorityActive).toBe(false);
    expect(f.sourceDiscrepancyDetected).toBe(false);
  });
});

describe('@sonde/core — 4. Empirical Round-Trip Exit Curve Engine', () => {
  it('interpolates exact Max Safe Trade Size for <=2% and <=5% friction', () => {
    const curve = analyzeRoundTripCurve(
      [makeProbe(0.25, 0.6), makeProbe(1, 1.5), makeProbe(5, 6.5)],
      60
    );
    expect(curve.verdict).toBe('clean');
    expect(curve.maxSafeSizeSol2Pct).toBeCloseTo(1.4, 2);
    expect(curve.maxSafeSizeSol5Pct).toBeCloseTo(3.8, 2);
  });

  it('scales down maxSafeSize proportionally when even the smallest probe exceeds threshold', () => {
    const curve = analyzeRoundTripCurve([makeProbe(0.25, 10), makeProbe(1, 30)], 60);
    // 0.25 * (2 / 10) = 0.05 SOL
    expect(curve.maxSafeSizeSol2Pct).toBeCloseTo(0.05, 3);
  });

  it('detects unsellable honeypots when buy succeeds and sell fails', () => {
    const curve = analyzeRoundTripCurve(
      [
        makeProbe(0.25, 0, {
          sellSuccess: false,
          sellOutLamports: null,
          sellPriceImpactPct: null,
          error: 'No exit route',
        }),
      ],
      60
    );
    expect(curve.isUnsellableTrap).toBe(true);
    expect(curve.verdict).toBe('unsellable');
  });

  it('detects severe >=85% round-trip loss on small probe as unsellable trap', () => {
    const curve = analyzeRoundTripCurve([makeProbe(0.25, 92)], 60);
    expect(curve.isUnsellableTrap).toBe(true);
    expect(curve.verdict).toBe('unsellable');
  });

  it('detects asymmetric exit traps (hidden sell tax where buy impact is tiny but round-trip loss is huge)', () => {
    const curve = analyzeRoundTripCurve(
      [
        makeProbe(1, 22, {
          buyPriceImpactPct: 0.4,
          sellPriceImpactPct: 21.5,
        }),
      ],
      60
    );
    expect(curve.hasAsymmetricExitTrap).toBe(true);
    expect(curve.verdict).toBe('asymmetric_trap');
  });

  it('clamps slightly negative arbitrage returns cleanly to 0% loss and sorts unsorted probes', () => {
    const curve = analyzeRoundTripCurve(
      [
        makeProbe(5, 1.2),
        makeProbe(0.25, 0, { sellOutLamports: 250_500_000 }), // tiny arb profit
      ],
      60
    );
    expect(curve.points[0]!.sizeSol).toBe(0.25);
    expect(curve.points[0]!.roundTripLossPct).toBe(0);
    expect(curve.points[1]!.sizeSol).toBe(5);
  });

  it('returns unavailable cleanly on empty probe list', () => {
    const curve = analyzeRoundTripCurve([], 60);
    expect(curve.available).toBe(false);
    expect(curve.verdict).toBe('unavailable');
    expect(curve.referenceLoss1SolPct).toBeNull();
  });
});

describe('@sonde/core — 5. Survival Score & Hard Circuit Breakers', () => {
  it('awards CLEAR (>= 80) for deep, organic, revoked, low-slippage assets', () => {
    const rep = makeReport();
    expect(rep.survival.verdict).toBe('CLEAR');
    expect(rep.survival.score).toBeGreaterThanOrEqual(85);
    expect(rep.survival.hardCapApplied).toBeNull();
  });

  it('hard-caps honeypots <= 10 CRITICAL regardless of deep TVL and clean custody', () => {
    const rep = makeReport();
    const score = computeSurvivalScore({
      roundTrip: analyzeRoundTripCurve([makeProbe(0.25, 95)], 60),
      forensics: rep.forensics,
      washIndex: rep.washIndex,
      liquidity: rep.liquidity,
    });
    expect(score.verdict).toBe('CRITICAL');
    expect(score.score).toBeLessThanOrEqual(10);
    expect(score.hardCapApplied).toContain('Unsellable');
  });

  it('hard-caps Token-2022 Non-Transferable <= 12 and Permanent Delegate <= 15', () => {
    const rep = makeReport();

    const nonTransfer = computeSurvivalScore({
      roundTrip: rep.roundTrip,
      forensics: { ...rep.forensics, isNonTransferable: true },
      washIndex: rep.washIndex,
      liquidity: rep.liquidity,
    });
    expect(nonTransfer.score).toBeLessThanOrEqual(12);
    expect(nonTransfer.verdict).toBe('CRITICAL');

    const permDel = computeSurvivalScore({
      roundTrip: rep.roundTrip,
      forensics: { ...rep.forensics, hasPermanentDelegate: true },
      washIndex: rep.washIndex,
      liquidity: rep.liquidity,
    });
    expect(permDel.score).toBeLessThanOrEqual(15);
    expect(permDel.verdict).toBe('CRITICAL');
  });

  it('hard-caps Token-2022 Default Frozen Account State <= 25', () => {
    const rep = makeReport();
    const frozen = computeSurvivalScore({
      roundTrip: rep.roundTrip,
      forensics: { ...rep.forensics, defaultAccountStateFrozen: true },
      washIndex: rep.washIndex,
      liquidity: rep.liquidity,
    });
    expect(frozen.score).toBeLessThanOrEqual(25);
    expect(frozen.verdict).toBe('CRITICAL');
  });

  it('penalizes extreme Top-10 concentration (>=75%) and ultra-fresh (<6h) pools', () => {
    const rep = makeReport();
    const risky = computeSurvivalScore({
      roundTrip: rep.roundTrip,
      forensics: { ...rep.forensics, top10HolderPct: 88.5 },
      washIndex: rep.washIndex,
      liquidity: { ...rep.liquidity, poolAgeHours: 1.5, totalLiquidityUsd: 12_000 },
    });
    expect(risky.score).toBeLessThan(rep.survival.score - 15);
    expect(risky.flags.some((f) => f.id === 'custody-top10-extreme')).toBe(true);
    expect(risky.flags.some((f) => f.id === 'depth-fresh-pool')).toBe(true);
  });
});

describe('@sonde/core — 6. Historical MRI Drift Engine', () => {
  const baseSnap: MriSnapshotRecord = {
    mint: 'MintDrift111',
    symbol: 'DRFT',
    survivalScore: 82,
    verdict: 'CLEAR',
    liquidityUsd: 400_000,
    washScore: 18,
    referenceLoss1SolPct: 0.9,
    priceUsd: 1.0,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    hasPermanentDelegate: false,
    receiptSha256: 'hash1',
    createdAt: '2026-12-04T19:00:00Z',
  };

  it('emits zero alerts when metrics remain stable or improve', () => {
    const nextSnap: MriSnapshotRecord = {
      ...baseSnap,
      survivalScore: 84,
      liquidityUsd: 420_000,
      washScore: 15,
      referenceLoss1SolPct: 0.8,
      createdAt: '2026-12-04T20:00:00Z',
    };
    const drift = computeMriDrift(baseSnap, nextSnap);
    expect(drift.scoreDelta).toBe(2);
    expect(drift.liquidityDeltaPct).toBeCloseTo(5, 1);
    expect(drift.triggeredAlerts).toHaveLength(0);
  });

  it('triggers SCORE_DROP, LIQUIDITY_DRAIN, WASH_SPIKE, EXIT_FRICTION_SPIKE, and AUTHORITY_CHANGE alerts simultaneously on rug deterioration', () => {
    const ruggedSnap: MriSnapshotRecord = {
      ...baseSnap,
      survivalScore: 41,
      verdict: 'HAZARD',
      liquidityUsd: 120_000, // -70% drain
      washScore: 74, // +56 spike
      referenceLoss1SolPct: 9.5, // +8.6% exit cliff
      hasPermanentDelegate: true,
      createdAt: '2026-12-04T20:00:00Z',
    };
    const drift = computeMriDrift(baseSnap, ruggedSnap);
    const types = drift.triggeredAlerts.map((a) => a.alertType);
    expect(types).toContain('SCORE_DROP');
    expect(types).toContain('LIQUIDITY_DRAIN');
    expect(types).toContain('WASH_SPIKE');
    expect(types).toContain('EXIT_FRICTION_SPIKE');
    expect(types).toContain('AUTHORITY_CHANGE');
    expect(drift.triggeredAlerts.every((a) => a.severity === 'critical')).toBe(true);
  });
});

describe('@sonde/core — 7. B2B & AI-Agent Pre-Trade Guardrail Policy Engine', () => {
  it('returns ALLOW for clean institutional tokens within friction and score limits', () => {
    const rep = makeReport();
    const res = evaluateGuardrailPolicy(rep, 1.0, { minSafetyScore: 70, maxFrictionBps: 200 });
    expect(res.decision).toBe('ALLOW');
    expect(res.violations).toHaveLength(0);
    expect(res.estimatedFrictionBps).toBe(60);
  });

  it('blocks trades exceeding 1.5x maxFrictionBps at large trade sizes', () => {
    const rep = makeReport();
    // At 25 SOL, probe friction is 7.8% = 780 bps; policy max = 300 bps (1.5x = 450 bps) -> BLOCK
    const bps = estimateFrictionBpsForSize(rep, 25);
    expect(bps).toBe(780);
    const res = evaluateGuardrailPolicy(rep, 25, { maxFrictionBps: 300 });
    expect(res.decision).toBe('BLOCK');
    expect(res.violations.some((v) => v.rule === 'MAX_ROUND_TRIP_FRICTION')).toBe(true);
  });

  it('enforces configurable blockActiveMintAuthority and blockToken2022PermanentDelegate rules', () => {
    const rep = makeReport();
    const withMintAuth: TokenMriReport = {
      ...rep,
      forensics: { ...rep.forensics, mintAuthorityActive: true },
    };

    const soft = evaluateGuardrailPolicy(withMintAuth, 1, { blockActiveMintAuthority: false });
    expect(soft.decision).toBe('WARN');

    const strict = evaluateGuardrailPolicy(withMintAuth, 1, { blockActiveMintAuthority: true });
    expect(strict.decision).toBe('BLOCK');

    const permDel: TokenMriReport = {
      ...rep,
      forensics: { ...rep.forensics, hasPermanentDelegate: true },
    };
    expect(
      evaluateGuardrailPolicy(permDel, 1, { blockToken2022PermanentDelegate: true }).decision
    ).toBe('BLOCK');
  });
});

describe('@sonde/core — 8. Wallet Portfolio MRI (Paper vs Real Liquid Exit Value)', () => {
  it('classifies toxic Token-2022 permanent delegate and unsellable holdings accurately', () => {
    const toxic = classifyWalletPositionRisk({
      paperValueUsd: 500,
      realExitValueUsd: null,
      sellable: false,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      hasPermanentDelegate: true,
      isNonTransferable: false,
      transferFeeBps: 0,
    });
    expect(toxic.riskLevel).toBe('toxic');
    expect(toxic.riskReasons.length).toBeGreaterThanOrEqual(2);
  });

  it('classifies unsellable dust/unpriced tokens as illiquid (never clean)', () => {
    const illiquid = classifyWalletPositionRisk({
      paperValueUsd: 0,
      realExitValueUsd: null,
      sellable: false,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
      hasPermanentDelegate: false,
      isNonTransferable: false,
      transferFeeBps: 0,
    });
    expect(illiquid.riskLevel).toBe('illiquid');
    expect(illiquid.riskLevel).not.toBe('clean');
    expect(illiquid.riskReasons[0]).toContain('No Jupiter exit route');
  });

  it('computes Paper Value vs Real Exit Value, Haircut %, Trapped Value, and Health Score accurately', () => {
    const positions: WalletPositionMri[] = [
      {
        mint: 'JUP',
        symbol: 'JUP',
        name: 'Jupiter',
        imageUrl: null,
        tokenStandard: 'spl-token',
        uiAmount: 1000,
        priceUsd: 0.5,
        paperValueUsd: 500,
        realExitValueUsd: 498,
        exitSolReturned: 8.3,
        exitHaircutPct: 0.4,
        sellable: true,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        hasPermanentDelegate: false,
        isNonTransferable: false,
        transferFeeBps: 0,
        riskLevel: 'clean',
        riskReasons: [],
      },
      {
        mint: 'SCAM',
        symbol: 'SCAM',
        name: 'Rug Token',
        imageUrl: null,
        tokenStandard: 'token-2022',
        uiAmount: 10000,
        priceUsd: 0.04,
        paperValueUsd: 400,
        realExitValueUsd: null,
        exitSolReturned: null,
        exitHaircutPct: null,
        sellable: false,
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
        hasPermanentDelegate: true,
        isNonTransferable: false,
        transferFeeBps: 500,
        riskLevel: 'toxic',
        riskReasons: ['No live Jupiter exit route to SOL (unsellable)'],
      },
    ];

    const portfolio = aggregateWalletPortfolioMri({
      address: 'Wallet1111111111111111111111111111111111111',
      generatedAt: '2026-12-04T20:00:00Z',
      dataTier: 'public',
      solanaSlot: 477_600_000,
      solPriceUsd: 50,
      nativeSolBalance: 2, // $100 native SOL
      totalSplAccountCount: 2,
      positions,
    });

    // Paper = $100 SOL + $500 JUP + $400 SCAM = $1,000
    expect(portfolio.totalPaperValueUsd).toBe(1000);
    // Real Exit = $100 SOL + $498 JUP + $0 SCAM = $598
    expect(portfolio.totalRealExitValueUsd).toBe(598);
    expect(portfolio.hiddenExitHaircutUsd).toBe(402);
    expect(portfolio.portfolioHaircutPct).toBeCloseTo(40.2, 1);
    expect(portfolio.trappedToxicValueUsd).toBe(400);
    expect(portfolio.toxicPositionsCount).toBe(1);
    expect(portfolio.portfolioHealthScore).toBeLessThan(40);
    expect(portfolio.attribution).toBe('Data by CoinGecko API');
  });
});

describe('@sonde/core — 9. Binary Token-2022 TLV Parser & Preflight Circuit Breaker', () => {
  function writeTlv(type: number, payload: Uint8Array): Uint8Array {
    const out = new Uint8Array(4 + payload.length);
    out[0] = type & 0xff;
    out[1] = (type >> 8) & 0xff;
    out[2] = payload.length & 0xff;
    out[3] = (payload.length >> 8) & 0xff;
    out.set(payload, 4);
    return out;
  }

  it('decodes raw 82-byte SPL Mint + binary Token-2022 TLV extensions directly from bytes', () => {
    const base = new Uint8Array(166);
    // mintAuthorityOption = 0 (revoked), supply = 1_000_000 (0x0f4240), decimals = 6, isInitialized = 1
    base[36] = 0x40;
    base[37] = 0x42;
    base[38] = 0x0f;
    base[44] = 6;
    base[45] = 1;
    // freezeAuthorityOption = 1 with non-zero pubkey
    base[46] = 1;
    base.fill(7, 50, 82);
    // Token-2022 AccountType = 1 (Mint)
    base[165] = 1;

    // TransferFeeConfig (type 1, 108B): newerTransferFee bps = 250 (2.5%) at offset 106..107
    const feeBody = new Uint8Array(108);
    feeBody[106] = 250;
    feeBody[107] = 0;
    feeBody[98] = 100; // newer maxFee = 100

    // MintCloseAuthority (type 3, 32B)
    const closeBody = new Uint8Array(32).fill(3);
    // ConfidentialTransferMint (type 4, 65B)
    const confBody = new Uint8Array(65);
    // DefaultAccountState = Frozen (type 5, 1B = 2)
    const frozenBody = new Uint8Array([2]);
    // NonTransferable (type 9, 0B)
    const nonTransferBody = new Uint8Array(0);
    // PermanentDelegate (type 12, 32B)
    const delegateBody = new Uint8Array(32).fill(9);
    // TransferHook (type 14, 64B: 32B auth + 32B programId)
    const hookBody = new Uint8Array(64);
    hookBody.fill(5, 32, 64);

    const tlvs = [
      writeTlv(1, feeBody),
      writeTlv(3, closeBody),
      writeTlv(4, confBody),
      writeTlv(5, frozenBody),
      writeTlv(9, nonTransferBody),
      writeTlv(12, delegateBody),
      writeTlv(14, hookBody),
    ];

    const totalLen = base.length + tlvs.reduce((s, b) => s + b.length, 0);
    const full = new Uint8Array(totalLen);
    full.set(base, 0);
    let offset = base.length;
    for (const tlv of tlvs) {
      full.set(tlv, offset);
      offset += tlv.length;
    }

    const decoded = parseRawSplMintAccount(full, {
      ownerProgramId: TOKEN_2022_PROGRAM_ID,
      currentEpoch: 650,
    });
    expect(decoded).not.toBeNull();
    expect(decoded!.mintAuthority).toBeNull();
    expect(decoded!.freezeAuthority).toBeTruthy();
    expect(decoded!.supplyRaw).toBe('1000000');
    expect(decoded!.decimals).toBe(6);
    expect(decoded!.isInitialized).toBe(true);

    const ext = decoded!.token2022Extensions;
    expect(ext.tlvVerified).toBe(true);
    expect(ext.hasTransferFee).toBe(true);
    expect(ext.transferFeeBps).toBe(250);
    expect(ext.hasMintCloseAuthority).toBe(true);
    expect(ext.hasConfidentialTransfer).toBe(true);
    expect(ext.defaultAccountStateFrozen).toBe(true);
    expect(ext.isNonTransferable).toBe(true);
    expect(ext.hasPermanentDelegate).toBe(true);
    expect(ext.hasTransferHook).toBe(true);
    expect(ext.transferHookProgramId).toBeTruthy();
  });

  it('hard-caps survival score <= 28 CRITICAL when onChainPreflight simulateTransaction reverts', () => {
    const rep = makeReport();
    const score = computeSurvivalScore({
      roundTrip: rep.roundTrip,
      forensics: rep.forensics,
      washIndex: rep.washIndex,
      liquidity: rep.liquidity,
      onChainPreflight: {
        executed: true,
        rpcSlot: 477_874_437,
        unitsConsumed: 18_420,
        programError: '{"InstructionError":[2,{"Custom":6001}]}',
        logsSample: ['Program TransferHook failed: custom program error: 0x1771'],
        mode: 'jupiter_swap_simulation',
        durationMs: 310,
      },
    });
    expect(score.score).toBeLessThanOrEqual(28);
    expect(score.verdict).toBe('CRITICAL');
    expect(score.flags.some((f) => f.id === 'exec-preflight-revert')).toBe(true);
  });

  it('infers institutional depth via Jupiter (zero sub-$20k penalty) when CoinGecko pool feed is throttled', () => {
    const rt = analyzeRoundTripCurve([makeProbe(1, 0.05), makeProbe(10, 0.12)], 60);
    const liq = analyzeLiquidityMicrostructure([], [], '15m', Date.now(), rt);
    expect(liq.liquidityProvenance).toBe('jupiter-depth-inferred');

    const rep = makeReport();
    const score = computeSurvivalScore({
      roundTrip: rt,
      forensics: rep.forensics,
      washIndex: rep.washIndex,
      liquidity: liq,
    });
    expect(score.pillars.depth).toBeGreaterThanOrEqual(82);
    expect(score.flags.some((f) => f.id === 'depth-thin-liq')).toBe(false);
    expect(score.flags.some((f) => f.id === 'depth-jupiter-inferred')).toBe(true);
  });

  it('separates Centralized Issuer Control (classic SPL + deep exit) from rugpull/PermanentDelegate risk without whitelists', () => {
    const rep = makeReport();
    const deepRt = analyzeRoundTripCurve([makeProbe(1, 0.02), makeProbe(10, 0.05)], 60);

    // Classic SPL with active mint & freeze + institutional exit => Centralized Issuer Control (CLEAR)
    const issuerAsset = computeSurvivalScore({
      roundTrip: deepRt,
      forensics: {
        ...rep.forensics,
        tokenStandard: 'spl-token',
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
      },
      washIndex: rep.washIndex,
      liquidity: rep.liquidity,
    });
    expect(issuerAsset.custodyProfile).toBe('centralized_issuer');
    expect(issuerAsset.score).toBeGreaterThanOrEqual(75);
    expect(issuerAsset.flags.some((f) => f.id === 'custody-centralized-issuer')).toBe(true);

    // Thin-liq SPL with active mint & freeze => severe rugpull risk (NOT centralized_issuer)
    const thinRt = analyzeRoundTripCurve([makeProbe(1, 6.5), makeProbe(10, 32)], 60);
    const rugAsset = computeSurvivalScore({
      roundTrip: thinRt,
      forensics: {
        ...rep.forensics,
        tokenStandard: 'spl-token',
        mintAuthorityActive: true,
        freezeAuthorityActive: true,
      },
      washIndex: rep.washIndex,
      liquidity: { ...rep.liquidity, totalLiquidityUsd: 4_000, liquidityProvenance: 'coingecko-pool' },
    });
    expect(rugAsset.custodyProfile).toBe('elevated_risk');
    expect(rugAsset.score).toBeLessThan(55);
    expect(rugAsset.flags.some((f) => f.id === 'custody-mint-active')).toBe(true);
  });

  it('enforces SPL/Token-2022 owner, rejects truncated TLV as unverified, and selects TransferFee by live cluster epoch', () => {
    const base = new Uint8Array(166);
    base[44] = 6;
    base[45] = 1;
    base[165] = 1;

    // Foreign program owner must be rejected
    expect(
      parseRawSplMintAccount(base, { ownerProgramId: '11111111111111111111111111111111' })
    ).toBeNull();

    // Build TransferFeeConfig with olderEpoch=100 (50 bps) & newerEpoch=500 (800 bps)
    const feeBody = new Uint8Array(108);
    feeBody[72] = 100; // olderEpoch = 100
    feeBody[88] = 50; // olderBps = 50
    feeBody[90] = 0xf4;
    feeBody[91] = 0x01; // newerEpoch = 500 (0x01f4)
    feeBody[106] = 0x20;
    feeBody[107] = 0x03; // newerBps = 800 (0x0320)

    const full = new Uint8Array(166 + 4 + 108);
    full.set(base, 0);
    full[166] = 1; // TransferFeeConfig
    full[168] = 108;
    full.set(feeBody, 170);

    const beforeActivation = parseRawSplMintAccount(full, {
      ownerProgramId: TOKEN_2022_PROGRAM_ID,
      currentEpoch: 450,
    });
    expect(beforeActivation!.token2022Extensions.tlvVerified).toBe(true);
    expect(beforeActivation!.token2022Extensions.transferFeeBps).toBe(50);
    expect(beforeActivation!.token2022Extensions.activeTransferFeeEpoch).toBe('100');

    const afterActivation = parseRawSplMintAccount(full, {
      ownerProgramId: TOKEN_2022_PROGRAM_ID,
      currentEpoch: 500,
    });
    expect(afterActivation!.token2022Extensions.tlvVerified).toBe(true);
    expect(afterActivation!.token2022Extensions.transferFeeStatus).toBe('VERIFIED');
    expect(afterActivation!.token2022Extensions.transferFeeBps).toBe(800);
    expect(afterActivation!.token2022Extensions.activeTransferFeeEpoch).toBe('500');

    // Missing cluster epoch MUST mark transferFeeStatus = UNAVAILABLE and tlvVerified = false
    const missingEpoch = parseRawSplMintAccount(full, {
      ownerProgramId: TOKEN_2022_PROGRAM_ID,
      currentEpoch: null,
    });
    expect(missingEpoch!.token2022Extensions.tlvVerified).toBe(false);
    expect(missingEpoch!.token2022Extensions.transferFeeStatus).toBe('UNAVAILABLE');
    expect(missingEpoch!.token2022Extensions.hasTransferFee).toBe(false);

    // Truncated TLV payload must NEVER be stamped tlvVerified: true
    const truncated = full.subarray(0, 166 + 4 + 40);
    const truncDecoded = parseRawSplMintAccount(truncated, {
      ownerProgramId: TOKEN_2022_PROGRAM_ID,
      currentEpoch: 500,
    });
    expect(truncDecoded!.token2022Extensions.tlvVerified).toBe(false);
    expect(truncDecoded!.token2022Extensions.tlvTruncated).toBe(true);
  });

  it('classifies upstream Jupiter 429/500 errors as evidence_unavailable rather than false honeypot', () => {
    const upstreamFailure = analyzeRoundTripCurve(
      [
        makeProbe(1, 0, {
          sellSuccess: false,
          sellOutLamports: null,
          sellPriceImpactPct: null,
          error: 'Jupiter quote failed: HTTP 503',
          errorKind: 'upstream_error',
          httpStatus: 503,
        }),
      ],
      60
    );
    expect(upstreamFailure.isUnsellableTrap).toBe(false);
    expect(upstreamFailure.verdict).toBe('evidence_unavailable');
    expect(upstreamFailure.evidenceStatus).toBe('upstream_error');
  });
});
