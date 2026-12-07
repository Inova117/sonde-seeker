import crypto from 'node:crypto';
import {
  analyzeRoundTripCurve,
  type RoundTripAnalysis,
  type SwapGuardEnvelope,
} from '@sonde/core';
import { BoundedLruCache } from '../cache.js';
import type { JupiterClient, JupiterQuoteResponse } from '../clients/jupiter.js';
import type { SolanaRpcClient } from '../clients/solanaRpc.js';

export type SwapGuardErrorCode =
  | 'GUARDRAIL_BLOCKED'
  | 'QUOTE_EXPIRED'
  | 'ROUTE_MISMATCH'
  | 'EXIT_EVIDENCE_UNAVAILABLE'
  | 'PREFLIGHT_REVERTED';

export class SwapGuardError extends Error {
  constructor(
    public readonly httpStatus: 403 | 409 | 503,
    public readonly code: SwapGuardErrorCode,
    message: string,
    public readonly detail?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'SwapGuardError';
  }
}

export interface BoundQuoteRecord {
  quoteId: string;
  mint: string;
  sizeSol: number;
  slippageBps: number;
  buyQuote: JupiterQuoteResponse;
  routeFingerprint: string;
  exitVerdict: SwapGuardEnvelope['exitVerdict'];
  exitLossPct: number | null;
  quoteIssuedAt: string;
  quoteExpiresAt: string;
}

const QUOTE_TTL_MS = 25_000;

export function computeRouteFingerprint(quote: JupiterQuoteResponse): string {
  const canonical = JSON.stringify({
    inputMint: quote.inputMint,
    outputMint: quote.outputMint,
    inAmount: quote.inAmount,
    outAmount: quote.outAmount,
    otherAmountThreshold: quote.otherAmountThreshold,
    slippageBps: quote.slippageBps,
    routePlan: (quote.routePlan ?? []).map((hop) => ({
      ammKey: hop.swapInfo?.ammKey ?? '',
      label: hop.swapInfo?.label ?? '',
      inputMint: hop.swapInfo?.inputMint ?? '',
      outputMint: hop.swapInfo?.outputMint ?? '',
      inAmount: hop.swapInfo?.inAmount ?? '',
      outAmount: hop.swapInfo?.outAmount ?? '',
      feeAmount: hop.swapInfo?.feeAmount ?? '',
      feeMint: hop.swapInfo?.feeMint ?? '',
      percent: hop.percent ?? 100,
    })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function sha256Base64Bytes(base64: string): string {
  return crypto.createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');
}

export function classifyExitVerdict(analysis: RoundTripAnalysis): SwapGuardEnvelope['exitVerdict'] {
  if (analysis.verdict === 'evidence_unavailable' || analysis.evidenceStatus === 'upstream_error') {
    return 'EVIDENCE_UNAVAILABLE';
  }
  if (analysis.verdict === 'unsellable' || analysis.isUnsellableTrap) {
    return 'BLOCK';
  }
  if (
    analysis.verdict === 'asymmetric_trap' ||
    analysis.hasAsymmetricExitTrap ||
    (analysis.referenceLoss1SolPct !== null && analysis.referenceLoss1SolPct >= 15)
  ) {
    return 'BLOCK';
  }
  if (analysis.verdict === 'unavailable' || analysis.referenceLoss1SolPct === null) {
    return 'EVIDENCE_UNAVAILABLE';
  }
  if (analysis.referenceLoss1SolPct >= 3) {
    return 'WARN';
  }
  return 'ALLOW';
}

function serializeSimError(err: unknown): string {
  return typeof err === 'string' ? err : JSON.stringify(err);
}

/**
 * Cryptographically binds pre-trade guardrail verdicts and live round-trip quotes
 * to the EXACT unsigned VersionedTransaction bytes handed to MWA, enforcing hard
 * server-side refusal on BLOCK verdicts, expired quotes, tampered routes, missing
 * exit evidence, and reverting exact-byte BPF preflight simulations.
 */
export class SwapGuardService {
  private readonly boundQuotes = new BoundedLruCache<string, BoundQuoteRecord>(250, 90_000);

  constructor(
    private readonly jupiter: JupiterClient,
    private readonly solanaRpc: SolanaRpcClient
  ) {}

  registerBoundQuote(params: {
    mint: string;
    sizeSol: number;
    slippageBps: number;
    buyQuote: JupiterQuoteResponse;
    analysis: RoundTripAnalysis;
    nowMs?: number;
  }): BoundQuoteRecord {
    const now = params.nowMs ?? Date.now();
    const quoteId = crypto.randomUUID();
    const record: BoundQuoteRecord = {
      quoteId,
      mint: params.mint,
      sizeSol: params.sizeSol,
      slippageBps: params.slippageBps,
      buyQuote: params.buyQuote,
      routeFingerprint: computeRouteFingerprint(params.buyQuote),
      exitVerdict: classifyExitVerdict(params.analysis),
      exitLossPct: params.analysis.points[0]?.roundTripLossPct ?? params.analysis.referenceLoss1SolPct,
      quoteIssuedAt: new Date(now).toISOString(),
      quoteExpiresAt: new Date(now + QUOTE_TTL_MS).toISOString(),
    };
    this.boundQuotes.set(quoteId, record, 90_000, now);
    return record;
  }

  async prepareGuardedSwap(params: {
    userPublicKey: string;
    outputMint: string;
    sizeSol: number;
    slippageBps: number;
    solPriceUsd: number;
    quoteId?: string;
    expectedRouteFingerprint?: string;
    nowMs?: number;
  }): Promise<{
    unsignedTransactionBase64: string;
    lastValidBlockHeight: number;
    prioritizationFeeLamports: number | null;
    expectedOutAmountRaw: string;
    priceImpactPct: number;
    slippageBps: number;
    guardEnvelope: SwapGuardEnvelope;
  }> {
    const now = params.nowMs ?? Date.now();
    let bound: BoundQuoteRecord;

    if (params.quoteId) {
      const existing = this.boundQuotes.get(params.quoteId, now);
      if (!existing) {
        throw new SwapGuardError(
          409,
          'QUOTE_EXPIRED',
          'Bound quote session expired or not found. Refresh round-trip quote before signing.'
        );
      }
      if (now > Date.parse(existing.quoteExpiresAt)) {
        throw new SwapGuardError(
          409,
          'QUOTE_EXPIRED',
          'Bound quote TTL expired (>25s). Re-quote live exit curve before preparing transaction.'
        );
      }
      if (existing.mint !== params.outputMint) {
        throw new SwapGuardError(
          409,
          'ROUTE_MISMATCH',
          'Requested outputMint does not match the bound round-trip quote mint.'
        );
      }
      if (
        Math.abs(existing.sizeSol - params.sizeSol) > 1e-9 ||
        existing.slippageBps !== params.slippageBps
      ) {
        throw new SwapGuardError(
          409,
          'ROUTE_MISMATCH',
          'Requested sizeSol or slippageBps does not match the bound round-trip quote.'
        );
      }
      if (!params.expectedRouteFingerprint) {
        throw new SwapGuardError(
          409,
          'ROUTE_MISMATCH',
          'expectedRouteFingerprint is required when preparing a bound quote.'
        );
      }
      const recomputedFp = computeRouteFingerprint(existing.buyQuote);
      if (
        params.expectedRouteFingerprint !== recomputedFp ||
        existing.routeFingerprint !== recomputedFp
      ) {
        throw new SwapGuardError(
          409,
          'ROUTE_MISMATCH',
          'Route fingerprint mismatch between displayed quote and transaction builder.'
        );
      }
      bound = existing;
    } else {
      // Fresh live dual-leg probe when caller invokes /api/swap/prepare directly
      const { probe, buyQuote } = await this.jupiter.probeSingleRoundTrip(
        params.outputMint,
        params.sizeSol,
        params.solPriceUsd,
        params.slippageBps
      );
      const analysis = analyzeRoundTripCurve([probe], params.solPriceUsd);
      const exitVerdict = classifyExitVerdict(analysis);
      if (exitVerdict === 'EVIDENCE_UNAVAILABLE' || !buyQuote) {
        throw new SwapGuardError(
          503,
          'EXIT_EVIDENCE_UNAVAILABLE',
          'Live two-way exit evidence unavailable from Jupiter; refusing blind transaction build.'
        );
      }
      bound = this.registerBoundQuote({
        mint: params.outputMint,
        sizeSol: params.sizeSol,
        slippageBps: params.slippageBps,
        buyQuote,
        analysis,
        nowMs: now,
      });
      if (params.expectedRouteFingerprint && params.expectedRouteFingerprint !== bound.routeFingerprint) {
        throw new SwapGuardError(
          409,
          'ROUTE_MISMATCH',
          'Caller expectedRouteFingerprint does not match live Jupiter route.'
        );
      }
    }

    // Enforce exit evidence availability & BLOCK refusal strictly
    if (bound.exitVerdict === 'EVIDENCE_UNAVAILABLE') {
      throw new SwapGuardError(
        503,
        'EXIT_EVIDENCE_UNAVAILABLE',
        'Exit leg verification failed due to upstream error; refusing blind swap build.'
      );
    }
    if (bound.exitVerdict === 'BLOCK') {
      throw new SwapGuardError(
        403,
        'GUARDRAIL_BLOCKED',
        'SONDE Guardrail BLOCKED swap preparation: unsellable exit trap or extreme exit haircut detected.',
        { exitLossPct: bound.exitLossPct, routeFingerprint: bound.routeFingerprint }
      );
    }

    // Enforce FRESH on-chain SPL/Token-2022 custody hard-blocks (bypassCache: true!) before building tx bytes
    const onChain = await this.solanaRpc.inspectMintAccount(params.outputMint, {
      bypassCache: true,
    });
    if (!onChain.verified || onChain.token2022Extensions.transferFeeStatus === 'UNAVAILABLE') {
      throw new SwapGuardError(
        503,
        'EXIT_EVIDENCE_UNAVAILABLE',
        `Fresh on-chain mint verification unavailable (${onChain.error ?? 'epoch/TLV unverified'}); refusing blind swap.`
      );
    }
    const ext = onChain.token2022Extensions;
    if (ext.hasPermanentDelegate || ext.isNonTransferable || ext.defaultAccountStateFrozen) {
      throw new SwapGuardError(
        403,
        'GUARDRAIL_BLOCKED',
        'SONDE Guardrail BLOCKED swap: destructive Token-2022 custody extension detected in binary TLV.',
        {
          hasPermanentDelegate: ext.hasPermanentDelegate,
          isNonTransferable: ext.isNonTransferable,
          defaultAccountStateFrozen: ext.defaultAccountStateFrozen,
        }
      );
    }

    // Build exact unsigned VersionedTransaction from the EXACT bound buyQuote
    const built = await this.jupiter.buildUnsignedSwapFromQuote(
      bound.buyQuote,
      params.userPublicKey
    );
    if (built.quoteResponse.slippageBps !== bound.slippageBps) {
      throw new SwapGuardError(
        409,
        'ROUTE_MISMATCH',
        `Built swap slippageBps (${built.quoteResponse.slippageBps}) does not match bound quote (${bound.slippageBps}).`
      );
    }
    const txMessageHash = sha256Base64Bytes(built.swapTransaction);

    // Run live simulateTransaction on the EXACT serialized bytes & ORIGINAL blockhash for the connected wallet!
    let preflightSlot: number | null = null;
    let preflightUnitsConsumed: number | null = null;
    let preflightProgramError: string | null = null;
    let preflightVerified = false;

    try {
      const sim = await this.solanaRpc.simulateTransactionBase64(built.swapTransaction, {
        replaceRecentBlockhash: false,
      });
      preflightSlot = sim.slot;
      preflightUnitsConsumed = sim.unitsConsumed;
      const hasLiteralNullErr =
        sim.errFieldPresent !== false &&
        Object.prototype.hasOwnProperty.call(sim, 'err') &&
        sim.err === null;
      if (!hasLiteralNullErr) {
        const errText =
          sim.errFieldPresent === false || !Object.prototype.hasOwnProperty.call(sim, 'err')
            ? 'MISSING_SIMULATION_ERR_FIELD'
            : serializeSimError(sim.err);
        throw new SwapGuardError(
          403,
          'PREFLIGHT_REVERTED',
          `Exact-byte simulateTransaction (original blockhash) failed for connected wallet: ${errText}`,
          {
            txMessageHash,
            rpcSlot: sim.slot,
            unitsConsumed: sim.unitsConsumed,
            preflightVerified: false,
            simErr: errText,
          }
        );
      }
      preflightProgramError = null;
      preflightVerified = true;
    } catch (err) {
      if (err instanceof SwapGuardError) throw err;
      throw new SwapGuardError(
        503,
        'EXIT_EVIDENCE_UNAVAILABLE',
        'Solana RPC exact-byte simulateTransaction unavailable; refusing unpreflighted swap.'
      );
    }

    // Compute Slippage-Protected Floor directly from outAmount & exact slippageBps sent to Jupiter /swap
    const slippageProtectedFloorRaw =
      /^\d+$/.test(bound.buyQuote.outAmount)
        ? (
            (BigInt(bound.buyQuote.outAmount) * BigInt(Math.max(0, 10_000 - bound.buyQuote.slippageBps))) /
            10_000n
          ).toString()
        : bound.buyQuote.outAmount;

    const envelopeBase: Omit<SwapGuardEnvelope, 'envelopeHash'> = {
      envelopeId: crypto.randomUUID(),
      mint: params.outputMint,
      connectedWallet: params.userPublicKey,
      inputAmountLamports: bound.buyQuote.inAmount,
      expectedOutAmountRaw: bound.buyQuote.outAmount,
      minOutputAmountRaw: slippageProtectedFloorRaw,
      slippageBps: bound.buyQuote.slippageBps,
      routeFingerprint: bound.routeFingerprint,
      exitVerdict: bound.exitVerdict,
      exitLossPct: bound.exitLossPct,
      quoteIssuedAt: bound.quoteIssuedAt,
      quoteExpiresAt: bound.quoteExpiresAt,
      txMessageHash,
      preflightVerified,
      preflightSlot,
      preflightUnitsConsumed,
      preflightProgramError,
    };
    const envelopeHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(envelopeBase))
      .digest('hex');

    return {
      unsignedTransactionBase64: built.swapTransaction,
      lastValidBlockHeight: built.lastValidBlockHeight,
      prioritizationFeeLamports: built.prioritizationFeeLamports ?? null,
      expectedOutAmountRaw: built.quoteResponse.outAmount,
      priceImpactPct: Number(built.quoteResponse.priceImpactPct) * 100,
      slippageBps: built.quoteResponse.slippageBps,
      guardEnvelope: { ...envelopeBase, envelopeHash },
    };
  }
}
