import crypto from 'node:crypto';
import {
  analyzeForensics,
  analyzeLiquidityMicrostructure,
  analyzeRoundTripCurve,
  analyzeWashIndex,
  computeSurvivalScore,
  type TokenMriReport,
} from '@sonde/core';
import type { AppConfig } from '../config.js';
import type { CoinGeckoClient } from '../clients/coingecko.js';
import type { SolanaRpcClient } from '../clients/solanaRpc.js';
import type { JupiterClient } from '../clients/jupiter.js';
import type { TxPreflightClient } from '../clients/txPreflight.js';
import type { SondeStore } from '../db/store.js';
import type { SentinelBus } from './sentinelBus.js';

/**
 * Computes a deterministic SHA-256 cryptographic receipt over canonical MRI outputs
 * for verifiable Proof Cards and B2B / AI-Agent pre-trade audit trails.
 */
export function computeMriReceiptHash(payload: {
  mint: string;
  generatedAt: string;
  solanaSlot: number | null;
  survivalScore: number;
  verdict: string;
  referenceLoss1SolPct: number | null;
  washScore: number;
  totalLiquidityUsd: number;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  hasPermanentDelegate: boolean;
}): string {
  const canonical = JSON.stringify({
    v: 'sonde-mri-v2',
    mint: payload.mint,
    generatedAt: payload.generatedAt,
    solanaSlot: payload.solanaSlot,
    survivalScore: payload.survivalScore,
    verdict: payload.verdict,
    referenceLoss1SolPct: payload.referenceLoss1SolPct,
    washScore: payload.washScore,
    totalLiquidityUsd: payload.totalLiquidityUsd,
    mintAuthorityActive: payload.mintAuthorityActive,
    freezeAuthorityActive: payload.freezeAuthorityActive,
    hasPermanentDelegate: payload.hasPermanentDelegate,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export class MriService {
  constructor(
    private readonly config: AppConfig,
    private readonly coingecko: CoinGeckoClient,
    private readonly solanaRpc: SolanaRpcClient,
    private readonly jupiter: JupiterClient,
    private readonly store?: SondeStore,
    private readonly bus?: SentinelBus,
    private readonly txPreflight?: TxPreflightClient
  ) {}

  async generateTokenMri(
    mint: string,
    timeframe: '5m' | '15m' | '1h' = '15m'
  ): Promise<TokenMriReport> {
    const t0 = performance.now();

    // Stage 1: Parallel CoinGecko token/pools, SOL benchmark, and direct Solana Mainnet RPC mint account
    const cgStart = performance.now();
    const rpcStart = performance.now();

    let solPriceUsd: number;
    let cgTokenBundle: Awaited<ReturnType<CoinGeckoClient['getTokenWithPools']>>;
    let onChain: Awaited<ReturnType<SolanaRpcClient['inspectMintAccount']>>;

    try {
      [solPriceUsd, cgTokenBundle, onChain] = await Promise.all([
        this.coingecko.getSolPriceUsd(),
        this.coingecko.getTokenWithPools(mint),
        this.solanaRpc.inspectMintAccount(mint),
      ]);
    } catch (err) {
      const cached = this.store?.getCachedMriReport(mint);
      if (cached) {
        return {
          ...cached.report,
          attribution: 'Data by CoinGecko API',
          cacheStatus: 'cached_snapshot',
          stale: true,
          cachedAt: cached.fetchedAt,
        };
      }
      throw err;
    }

    // If Solana Public RPC 429'd/tripped breaker, reuse last verified SQLite on-chain state if present
    let usedStaleRpc = false;
    if (!onChain.verified) {
      const cached = this.store?.getCachedMriReport(mint);
      if (cached?.report.onChain.verified) {
        onChain = cached.report.onChain;
        usedStaleRpc = true;
      }
    }

    const rpcMs = Math.round(performance.now() - rpcStart);
    const sortedPools = [...cgTokenBundle.pools].sort((a, b) => b.reserveUsd - a.reserveUsd);
    const primaryPool = sortedPools[0] ?? null;

    // Stage 2: Parallel OHLCV, trade tape, 4-size Jupiter round-trip probes, and real simulateTransaction preflight
    const jupStart = performance.now();
    const [candles, trades, probes, onChainPreflight] = await Promise.all([
      primaryPool
        ? this.coingecko.getPoolOhlcv(primaryPool.poolAddress, timeframe, 64).catch(() => [])
        : Promise.resolve([]),
      primaryPool
        ? this.coingecko.getPoolTrades(primaryPool.poolAddress).catch(() => [])
        : Promise.resolve([]),
      this.jupiter.probeRoundTripCurve(mint, solPriceUsd, [0.25, 1, 5, 25]).catch(() => []),
      this.txPreflight
        ? this.txPreflight.simulateTokenPreflight({ mint }).catch(() => ({
            executed: false,
            rpcSlot: null,
            unitsConsumed: null,
            programError: null,
            logsSample: [],
            mode: 'rpc_unavailable' as const,
            durationMs: 0,
          }))
        : Promise.resolve(undefined),
    ]);

    const cgMs = Math.round(performance.now() - cgStart);
    const jupMs = Math.round(performance.now() - jupStart);

    // Stage 3: Pure quantitative microstructure & safety engine (@sonde/core)
    const roundTrip = analyzeRoundTripCurve(probes, solPriceUsd);
    const washIndex = analyzeWashIndex(trades);
    const liquidity = analyzeLiquidityMicrostructure(
      sortedPools,
      candles,
      timeframe,
      Date.now(),
      roundTrip
    );
    const forensics = analyzeForensics(onChain, cgTokenBundle.token);
    const survival = computeSurvivalScore({
      roundTrip,
      forensics,
      washIndex,
      liquidity,
      onChainPreflight,
    });

    const generatedAt = new Date().toISOString();
    const receiptSha256 = computeMriReceiptHash({
      mint,
      generatedAt,
      solanaSlot: onChain.slot,
      survivalScore: survival.score,
      verdict: survival.verdict,
      referenceLoss1SolPct: roundTrip.referenceLoss1SolPct,
      washScore: washIndex.washScore,
      totalLiquidityUsd: liquidity.totalLiquidityUsd,
      mintAuthorityActive: forensics.mintAuthorityActive,
      freezeAuthorityActive: forensics.freezeAuthorityActive,
      hasPermanentDelegate: forensics.hasPermanentDelegate,
    });

    // Stage 4: Persist snapshot in SQLite WAL, compute historical drift, and stream live SSE alerts
    let drift = null;
    if (this.store) {
      try {
        const recorded = this.store.recordMriSnapshot({
          mint,
          symbol: cgTokenBundle.token.symbol,
          survivalScore: survival.score,
          verdict: survival.verdict,
          liquidityUsd: liquidity.totalLiquidityUsd,
          washScore: washIndex.washScore,
          referenceLoss1SolPct: roundTrip.referenceLoss1SolPct,
          priceUsd: cgTokenBundle.token.priceUsd,
          mintAuthorityActive: forensics.mintAuthorityActive,
          freezeAuthorityActive: forensics.freezeAuthorityActive,
          hasPermanentDelegate: forensics.hasPermanentDelegate,
          receiptSha256,
          createdAt: generatedAt,
        });
        drift = recorded.drift;
        this.bus?.publish({ type: 'snapshot', payload: recorded.saved });
        for (const alert of recorded.newAlerts) {
          this.bus?.publish({ type: 'alert', payload: alert });
        }
      } catch {
        // Persistence errors never block returning a live MRI report
      }
    }

    const totalMs = Math.round(performance.now() - t0);

    const report: TokenMriReport = {
      mint,
      generatedAt,
      attribution: 'Data by CoinGecko API',
      dataTier: this.config.coingeckoTier,
      solPriceUsd,
      token: cgTokenBundle.token,
      primaryPool,
      pools: sortedPools.slice(0, 8),
      onChain,
      ohlcv: {
        timeframe,
        candles,
      },
      recentTrades: trades.slice(0, 40),
      washIndex,
      liquidity,
      forensics,
      roundTrip,
      onChainPreflight,
      survival,
      receiptSha256,
      drift,
      cacheStatus: usedStaleRpc ? 'cached_snapshot' : 'live',
      stale: usedStaleRpc,
      timingsMs: {
        total: totalMs,
        coingecko: cgMs,
        solanaRpc: rpcMs,
        jupiter: jupMs,
      },
    };

    try {
      this.store?.saveCachedMriReport(mint, report);
    } catch {
      // never block returning live report
    }

    return report;
  }
}
