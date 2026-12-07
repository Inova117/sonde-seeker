import { SOL_MINT, type ProbeErrorKind, type RoundTripProbeInput } from '@sonde/core';
import type { AppConfig } from '../config.js';
import type { SwrCache } from '../cache.js';

const LAMPORTS_PER_SOL = 1_000_000_000;

export class JupiterQuoteError extends Error {
  constructor(
    message: string,
    public readonly errorKind: ProbeErrorKind,
    public readonly httpStatus: number | null
  ) {
    super(message);
    this.name = 'JupiterQuoteError';
  }
}

function classifyJupiterError(err: unknown): {
  message: string;
  errorKind: ProbeErrorKind;
  httpStatus: number | null;
} {
  if (err instanceof JupiterQuoteError) {
    return { message: err.message, errorKind: err.errorKind, httpStatus: err.httpStatus };
  }
  const msg = err instanceof Error ? err.message : 'Jupiter quote failed';
  // Explicit route absence vs upstream transient failure
  const isNoRoute =
    /no route|could not find any route|not tradable|token not tradable/i.test(msg);
  return {
    message: msg,
    errorKind: isNoRoute ? 'no_route' : 'upstream_error',
    httpStatus: null,
  };
}

export interface JupiterQuoteResponse {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan?: Array<{
    swapInfo?: {
      ammKey?: string;
      label?: string;
      inputMint?: string;
      outputMint?: string;
      inAmount?: string;
      outAmount?: string;
      feeAmount?: string;
      feeMint?: string;
    };
    percent?: number;
  }>;
}

export interface JupiterSwapBuildResult {
  swapTransaction: string;
  lastValidBlockHeight: number;
  prioritizationFeeLamports?: number;
  quoteResponse: JupiterQuoteResponse;
}

function extractRouteLabels(quote: JupiterQuoteResponse): string[] {
  const labels = (quote.routePlan ?? [])
    .map((hop) => hop.swapInfo?.label)
    .filter((l): l is string => typeof l === 'string' && l.length > 0);
  return Array.from(new Set(labels));
}

function parsePriceImpactPct(raw: string | undefined): number | null {
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  // Jupiter returns fractional impact (e.g. "0.0367" == 3.67%)
  return Math.abs(parsed) * 100;
}

export class JupiterClient {
  private readonly baseUrl: string;
  private readonly cache: SwrCache;

  constructor(config: AppConfig, cache: SwrCache) {
    this.baseUrl = config.jupiterApiBaseUrl;
    this.cache = cache;
  }

  async getQuote(params: {
    inputMint: string;
    outputMint: string;
    amountRaw: string;
    slippageBps?: number;
  }): Promise<JupiterQuoteResponse> {
    const slippageBps = params.slippageBps ?? 100;
    const url =
      `${this.baseUrl}/quote?inputMint=${encodeURIComponent(params.inputMint)}` +
      `&outputMint=${encodeURIComponent(params.outputMint)}` +
      `&amount=${encodeURIComponent(params.amountRaw)}` +
      `&slippageBps=${slippageBps}`;

    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SONDE-Seeker-Terminal/1.0',
      },
      signal: AbortSignal.timeout(9_000),
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: string; message?: string };
        if (errJson.error || errJson.message) {
          detail = errJson.error ?? errJson.message ?? detail;
        }
      } catch {
        // ignore JSON parse failure
      }
      const isUpstream = res.status === 429 || res.status >= 500;
      const isNoRoute =
        res.status === 400 &&
        /no route|could not find any route|not tradable|zero amount/i.test(detail);
      throw new JupiterQuoteError(
        `Jupiter quote failed: ${detail}`,
        isUpstream ? 'upstream_error' : isNoRoute ? 'no_route' : 'upstream_error',
        res.status
      );
    }

    return (await res.json()) as JupiterQuoteResponse;
  }

  /**
   * Executes a live dual-leg round-trip simulation (`SOL -> Mint` immediately followed
   * by `Mint -> SOL` on the exact returned token amount) for a single SOL size.
   */
  async probeSingleRoundTrip(
    mint: string,
    sizeSol: number,
    solPriceUsd: number,
    slippageBps = 150
  ): Promise<{
    probe: RoundTripProbeInput;
    buyQuote: JupiterQuoteResponse | null;
    sellQuote: JupiterQuoteResponse | null;
  }> {
    const lamportsIn = Math.max(1_000_000, Math.round(sizeSol * LAMPORTS_PER_SOL));
    const sizeUsd = sizeSol * solPriceUsd;

    // Special case: if user inspects wrapped SOL itself, round-trip friction is 0%
    if (mint === SOL_MINT) {
      return {
        probe: {
          sizeSol,
          sizeUsd,
          lamportsIn,
          buySuccess: true,
          buyOutAmountRaw: String(lamportsIn),
          buyPriceImpactPct: 0,
          buyRouteLabels: ['Native SOL'],
          sellSuccess: true,
          sellOutLamports: lamportsIn,
          sellPriceImpactPct: 0,
          sellRouteLabels: ['Native SOL'],
          error: null,
        },
        buyQuote: null,
        sellQuote: null,
      };
    }

    let buyQuote: JupiterQuoteResponse;
    try {
      buyQuote = await this.getQuote({
        inputMint: SOL_MINT,
        outputMint: mint,
        amountRaw: String(lamportsIn),
        slippageBps,
      });
    } catch (err) {
      const classified = classifyJupiterError(err);
      return {
        probe: {
          sizeSol,
          sizeUsd,
          lamportsIn,
          buySuccess: false,
          buyOutAmountRaw: null,
          buyPriceImpactPct: null,
          buyRouteLabels: [],
          sellSuccess: false,
          sellOutLamports: null,
          sellPriceImpactPct: null,
          sellRouteLabels: [],
          error: classified.message,
          errorKind: classified.errorKind,
          httpStatus: classified.httpStatus,
        },
        buyQuote: null,
        sellQuote: null,
      };
    }

    const buyOutAmountRaw = buyQuote.outAmount;
    const buyPriceImpactPct = parsePriceImpactPct(buyQuote.priceImpactPct);
    const buyRouteLabels = extractRouteLabels(buyQuote);

    try {
      const sellQuote = await this.getQuote({
        inputMint: mint,
        outputMint: SOL_MINT,
        amountRaw: buyOutAmountRaw,
        slippageBps,
      });

      const sellOutLamports = Number(sellQuote.outAmount);
      return {
        probe: {
          sizeSol,
          sizeUsd,
          lamportsIn,
          buySuccess: true,
          buyOutAmountRaw,
          buyPriceImpactPct,
          buyRouteLabels,
          sellSuccess: Number.isFinite(sellOutLamports) && sellOutLamports > 0,
          sellOutLamports: Number.isFinite(sellOutLamports) ? sellOutLamports : null,
          sellPriceImpactPct: parsePriceImpactPct(sellQuote.priceImpactPct),
          sellRouteLabels: extractRouteLabels(sellQuote),
          error: null,
          errorKind: 'none',
          httpStatus: 200,
        },
        buyQuote,
        sellQuote,
      };
    } catch (err) {
      const classified = classifyJupiterError(err);
      return {
        probe: {
          sizeSol,
          sizeUsd,
          lamportsIn,
          buySuccess: true,
          buyOutAmountRaw,
          buyPriceImpactPct,
          buyRouteLabels,
          sellSuccess: false,
          sellOutLamports: null,
          sellPriceImpactPct: null,
          sellRouteLabels: [],
          error: classified.message,
          errorKind: classified.errorKind,
          httpStatus: classified.httpStatus,
        },
        buyQuote,
        sellQuote: null,
      };
    }
  }

  /**
   * Probes 4 realistic Solana mobile trade sizes in parallel (0.25, 1, 5, 25 SOL)
   * to construct an empirical Buy vs Round-Trip Exit Friction Curve.
   */
  async probeRoundTripCurve(
    mint: string,
    solPriceUsd: number,
    sizesSol: number[] = [0.25, 1, 5, 25]
  ): Promise<RoundTripProbeInput[]> {
    const cacheKey = `jup:curve:${mint}:${sizesSol.join(',')}`;
    return this.cache.getOrLoad(cacheKey, 20_000, 90_000, async () => {
      const results = await Promise.all(
        sizesSol.map((size) => this.probeSingleRoundTrip(mint, size, solPriceUsd))
      );
      return results.map((r) => r.probe);
    });
  }

  async buildUnsignedSwapFromQuote(
    quoteResponse: JupiterQuoteResponse,
    userPublicKey: string
  ): Promise<JupiterSwapBuildResult> {
    const res = await fetch(`${this.baseUrl}/swap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'SONDE-Seeker-Terminal/2.1',
      },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
        prioritizationFeeLamports: 'auto',
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Jupiter swap build failed (${res.status}): ${text.slice(0, 180)}`);
    }

    const data = (await res.json()) as {
      swapTransaction: string;
      lastValidBlockHeight: number;
      prioritizationFeeLamports?: number;
    };

    return {
      swapTransaction: data.swapTransaction,
      lastValidBlockHeight: data.lastValidBlockHeight,
      prioritizationFeeLamports: data.prioritizationFeeLamports,
      quoteResponse,
    };
  }

  /**
   * Builds a real unsigned VersionedTransaction (base64) via Jupiter Swap v1
   * ready for Seeker Mobile Wallet Adapter (MWA 2.0) / Seed Vault biometric signing.
   */
  async buildUnsignedSwapTransaction(params: {
    userPublicKey: string;
    outputMint: string;
    sizeSol: number;
    slippageBps: number;
  }): Promise<JupiterSwapBuildResult> {
    const lamportsIn = Math.max(1_000_000, Math.round(params.sizeSol * LAMPORTS_PER_SOL));
    const quoteResponse = await this.getQuote({
      inputMint: SOL_MINT,
      outputMint: params.outputMint,
      amountRaw: String(lamportsIn),
      slippageBps: params.slippageBps,
    });

    return this.buildUnsignedSwapFromQuote(quoteResponse, params.userPublicKey);
  }
}
