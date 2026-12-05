import crypto from 'node:crypto';
import {
  evaluateGuardrailPolicy,
  type GuardrailEvaluationResult,
  type GuardrailPolicy,
} from '@sonde/core';
import type { MriService } from './mriService.js';

export function computeGuardrailReceiptHash(params: {
  mint: string;
  tradeSizeSol: number;
  decision: string;
  survivalScore: number;
  estimatedFrictionBps: number | null;
  solanaSlot: number | null;
  evaluatedAt: string;
  mriReceiptSha256: string | undefined;
}): string {
  const canonical = JSON.stringify({
    v: 'sonde-guardrail-v2',
    mint: params.mint,
    tradeSizeSol: params.tradeSizeSol,
    decision: params.decision,
    survivalScore: params.survivalScore,
    estimatedFrictionBps: params.estimatedFrictionBps,
    solanaSlot: params.solanaSlot,
    evaluatedAt: params.evaluatedAt,
    mriReceiptSha256: params.mriReceiptSha256 ?? null,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * B2B & Autonomous AI-Agent Pre-Trade Guardrail Service.
 * Evaluates a live 3-layer Token MRI against caller-configured safety guardrails
 * and signs a deterministic SHA-256 verification receipt.
 */
export class GuardrailService {
  constructor(private readonly mriService: MriService) {}

  async evaluate(params: {
    mint: string;
    tradeSizeSol: number;
    policy?: Partial<GuardrailPolicy>;
  }): Promise<GuardrailEvaluationResult> {
    const report = await this.mriService.generateTokenMri(params.mint, '15m');
    const evaluation = evaluateGuardrailPolicy(report, params.tradeSizeSol, params.policy);
    const evaluatedAt = new Date().toISOString();

    const receiptSha256 = computeGuardrailReceiptHash({
      mint: report.mint,
      tradeSizeSol: params.tradeSizeSol,
      decision: evaluation.decision,
      survivalScore: report.survival.score,
      estimatedFrictionBps: evaluation.estimatedFrictionBps,
      solanaSlot: report.onChain.slot,
      evaluatedAt,
      mriReceiptSha256: report.receiptSha256,
    });

    return {
      mint: report.mint,
      symbol: report.token.symbol,
      tradeSizeSol: params.tradeSizeSol,
      decision: evaluation.decision,
      survivalScore: report.survival.score,
      verdict: report.survival.verdict,
      estimatedFrictionBps: evaluation.estimatedFrictionBps,
      maxSafeSol2Pct: report.roundTrip.maxSafeSizeSol2Pct,
      maxSafeSol5Pct: report.roundTrip.maxSafeSizeSol5Pct,
      policy: evaluation.policy,
      violations: evaluation.violations,
      receiptSha256,
      solanaSlot: report.onChain.slot,
      attribution: 'Data by CoinGecko API',
      evaluatedAt,
    };
  }
}
