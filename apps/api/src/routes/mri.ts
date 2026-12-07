import type { Hono } from 'hono';
import { analyzeRoundTripCurve, computeMriDrift } from '@sonde/core';
import type { AppDependencies } from '../server.js';
import { SwapGuardError } from '../services/swapGuardService.js';
import { mintSchema, roundTripQuerySchema, swapPrepareSchema } from './validation.js';

export function registerMriRoutes(app: Hono, deps: AppDependencies): void {
  app.get('/api/mri/:mint', async (c) => {
    const mintParse = mintSchema.safeParse(c.req.param('mint'));
    if (!mintParse.success) {
      return c.json(
        { error: 'Invalid Solana mint address', detail: mintParse.error.issues[0]?.message },
        400
      );
    }

    const rawTf = c.req.query('timeframe') ?? '15m';
    const timeframe = rawTf === '5m' || rawTf === '1h' ? rawTf : '15m';

    try {
      const report = await deps.mriService.generateTokenMri(mintParse.data, timeframe);
      return c.json(report);
    } catch (err) {
      return c.json(
        {
          error: 'Failed to compute Token MRI',
          detail: err instanceof Error ? err.message : 'Unknown error',
        },
        502
      );
    }
  });

  app.get('/api/mri/:mint/history', (c) => {
    const mintParse = mintSchema.safeParse(c.req.param('mint'));
    if (!mintParse.success) {
      return c.json(
        { error: 'Invalid Solana mint address', detail: mintParse.error.issues[0]?.message },
        400
      );
    }

    const limit = Math.max(1, Math.min(100, Number(c.req.query('limit') ?? 30) || 30));
    const snapshots = deps.store.getMriHistory(mintParse.data, limit);
    const alerts = deps.store.listAlerts({ mint: mintParse.data, limit: 20 });

    let latestDrift = null;
    if (snapshots.length >= 2) {
      latestDrift = computeMriDrift(snapshots[snapshots.length - 2]!, snapshots[snapshots.length - 1]!);
    }

    return c.json({
      mint: mintParse.data,
      attribution: 'Data by CoinGecko API',
      snapshots,
      latestDrift,
      alerts,
    });
  });

  app.get('/api/quote/roundtrip', async (c) => {
    const parsed = roundTripQuerySchema.safeParse({
      mint: c.req.query('mint'),
      sizeSol: c.req.query('sizeSol'),
      slippageBps: c.req.query('slippageBps') ?? 150,
    });

    if (!parsed.success) {
      return c.json(
        { error: 'Invalid round-trip quote parameters', detail: parsed.error.issues[0]?.message },
        400
      );
    }

    try {
      const solPriceUsd = await deps.coingecko.getSolPriceUsd();
      const { probe, buyQuote, sellQuote } = await deps.jupiter.probeSingleRoundTrip(
        parsed.data.mint,
        parsed.data.sizeSol,
        solPriceUsd,
        parsed.data.slippageBps
      );
      const analysis = analyzeRoundTripCurve([probe], solPriceUsd);
      const boundQuote = buyQuote
        ? deps.swapGuardService.registerBoundQuote({
            mint: parsed.data.mint,
            sizeSol: parsed.data.sizeSol,
            slippageBps: parsed.data.slippageBps,
            buyQuote,
            analysis,
          })
        : null;

      return c.json({
        mint: parsed.data.mint,
        attribution: 'Data by CoinGecko API',
        solPriceUsd,
        point: analysis.points[0] ?? null,
        verdict: analysis.verdict,
        evidenceStatus: analysis.evidenceStatus ?? 'verified',
        buyOutAmountRaw: buyQuote?.outAmount ?? null,
        sellOutLamports: sellQuote?.outAmount ?? null,
        slippageBps: parsed.data.slippageBps,
        boundQuote: boundQuote
          ? {
              quoteId: boundQuote.quoteId,
              routeFingerprint: boundQuote.routeFingerprint,
              exitVerdict: boundQuote.exitVerdict,
              quoteIssuedAt: boundQuote.quoteIssuedAt,
              quoteExpiresAt: boundQuote.quoteExpiresAt,
            }
          : null,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      return c.json(
        {
          error: 'Round-trip quote simulation failed',
          detail: err instanceof Error ? err.message : 'Unknown error',
        },
        502
      );
    }
  });

  app.post('/api/swap/prepare', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON request body' }, 400);
    }

    const parsed = swapPrepareSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: 'Invalid swap parameters', detail: parsed.error.issues[0]?.message },
        400
      );
    }

    try {
      const solPriceUsd = await deps.coingecko.getSolPriceUsd().catch(() => 0);
      const built = await deps.swapGuardService.prepareGuardedSwap({
        userPublicKey: parsed.data.userPublicKey,
        outputMint: parsed.data.outputMint,
        sizeSol: parsed.data.sizeSol,
        slippageBps: parsed.data.slippageBps,
        solPriceUsd,
        quoteId: parsed.data.quoteId,
        expectedRouteFingerprint: parsed.data.expectedRouteFingerprint,
      });
      return c.json({
        status: 'unsigned_ready_for_mwa',
        unsignedTransactionBase64: built.unsignedTransactionBase64,
        lastValidBlockHeight: built.lastValidBlockHeight,
        prioritizationFeeLamports: built.prioritizationFeeLamports,
        expectedOutAmountRaw: built.expectedOutAmountRaw,
        priceImpactPct: built.priceImpactPct,
        slippageBps: built.slippageBps,
        guardEnvelope: built.guardEnvelope,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof SwapGuardError) {
        return c.json(
          {
            error: err.message,
            code: err.code,
            detail: err.detail ?? null,
          },
          err.httpStatus
        );
      }
      return c.json(
        {
          error: 'Failed to prepare unsigned Jupiter swap transaction',
          code: 'EXIT_EVIDENCE_UNAVAILABLE',
          detail: err instanceof Error ? err.message : 'Unknown error',
        },
        503
      );
    }
  });
}
