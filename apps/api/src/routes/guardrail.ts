import type { Hono } from 'hono';
import type { AppDependencies } from '../server.js';
import { guardrailEvaluateSchema } from './validation.js';

export function registerGuardrailRoutes(app: Hono, deps: AppDependencies): void {
  app.post('/api/guardrail/evaluate', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON request body' }, 400);
    }

    const parsed = guardrailEvaluateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: 'Invalid guardrail evaluation payload', detail: parsed.error.issues[0]?.message },
        400
      );
    }

    try {
      const evaluation = await deps.guardrailService.evaluate(parsed.data);
      return c.json(evaluation);
    } catch (err) {
      return c.json(
        {
          error: 'Guardrail evaluation failed',
          detail: err instanceof Error ? err.message : 'Unknown error',
        },
        502
      );
    }
  });

  app.get('/api/agent-manifest.json', (c) => {
    return c.json({
      schemaVersion: '1.0.0',
      name: 'SONDE Long-Tail Microstructure & Guardrail Oracle',
      version: '2.1.0',
      chain: 'solana:mainnet',
      attribution: 'Data by CoinGecko API',
      description:
        'Deterministic pre-trade microstructure MRI, Token-2022 custody verifier, empirical Jupiter round-trip exit simulator, and wallet liquid-exit analyzer for Solana Seeker & autonomous AI trading agents.',
      capabilities: [
        'token_microstructure_mri',
        'empirical_round_trip_exit_curve',
        'token_2022_extension_forensics',
        'wallet_portfolio_liquid_exit_mri',
        'historical_risk_drift_sse',
        'deterministic_pre_trade_guardrail_receipt',
      ],
      endpoints: [
        {
          id: 'guardrail_evaluate',
          method: 'POST',
          path: '/api/guardrail/evaluate',
          summary:
            'Evaluate a planned Solana swap against configurable safety & round-trip friction policy. Returns ALLOW/WARN/BLOCK, maxSafeSol, violations, and SHA-256 receipt.',
          requestSchema: {
            mint: 'Solana Base58 mint address (required)',
            tradeSizeSol: 'number (0.01..1000, default 1)',
            policy: {
              minSafetyScore: 'number (0..100, default 60)',
              maxFrictionBps: 'integer (10..10000, default 500)',
              maxWashScore: 'number (0..100, default 65)',
              blockToken2022PermanentDelegate: 'boolean (default true)',
              blockActiveMintAuthority: 'boolean (default false)',
              blockActiveFreezeAuthority: 'boolean (default false)',
            },
          },
        },
        {
          id: 'token_mri',
          method: 'GET',
          path: '/api/mri/{mint}?timeframe=5m|15m|1h',
          summary:
            'Run full 3-layer MRI (CoinGecko Onchain tape + OHLCV + Solana RPC Token-2022 + Jupiter 4-size round-trip curve) and persist SQLite snapshot.',
        },
        {
          id: 'token_mri_history',
          method: 'GET',
          path: '/api/mri/{mint}/history',
          summary: 'Retrieve historical SQLite MRI snapshots, computed risk drift deltas, and triggered alerts.',
        },
        {
          id: 'wallet_portfolio_mri',
          method: 'GET',
          path: '/api/wallet/{address}/mri',
          summary:
            'Inspect any Solana wallet for Paper Value vs Real Liquid Exit Value across SPL & Token-2022 holdings.',
        },
        {
          id: 'sentinel_stream',
          method: 'GET',
          path: '/api/sentinel/stream',
          summary: 'Live Server-Sent Events (SSE) stream of MRI snapshots and risk drift anomaly alerts.',
        },
        {
          id: 'swap_prepare',
          method: 'POST',
          path: '/api/swap/prepare',
          summary:
            'Build an unsigned Jupiter VersionedTransaction (base64) ready for non-custodial MWA 2.0 / Seed Vault signing.',
        },
      ],
    });
  });
}
