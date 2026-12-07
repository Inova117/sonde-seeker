import type {
  DataSourceTier,
  GuardrailEvaluationResult,
  GuardrailPolicy,
  MainnetBacktestReport,
  MriHistoryResponse,
  RadarItem,
  RadarResponse,
  RoundTripPoint,
  SentinelAnomalyAlert,
  SwapGuardEnvelope,
  TokenMriReport,
  WalletPortfolioMriReport,
} from '@sonde/core';

const API_OVERRIDE_KEY = 'sonde_api_base_url';
const BUILD_TIME_API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/$/, '') ?? '';

/**
 * Resolves the SONDE API base URL cleanly for:
 * 1) Optional runtime override (localStorage) for pointing an installed APK to production HTTPS without rebuilding
 * 2) Build-time VITE_API_BASE_URL (for production Seeker APK / CDN builds)
 * 3) Same-origin relative URLs (for unified `pnpm start` server & Vite dev proxy)
 */
export function resolveApiBaseUrl(): string {
  try {
    const runtime = window.localStorage.getItem(API_OVERRIDE_KEY)?.trim();
    if (runtime && (runtime.startsWith('https://') || runtime.startsWith('http://'))) {
      return runtime.replace(/\/$/, '');
    }
  } catch {
    // storage unavailable
  }
  return BUILD_TIME_API_BASE;
}

export function setApiBaseUrlOverride(url: string | null): void {
  try {
    if (!url || !url.trim()) {
      window.localStorage.removeItem(API_OVERRIDE_KEY);
    } else {
      window.localStorage.setItem(API_OVERRIDE_KEY, url.trim().replace(/\/$/, ''));
    }
  } catch {
    // ignore
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = resolveApiBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      (typeof data.detail === 'string' && data.detail) ||
      (typeof data.error === 'string' && data.error) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  attribution: 'Data by CoinGecko API';
  coingeckoTier: DataSourceTier;
  solanaSlot: number | null;
  solPriceUsd: number | null;
  cacheEntries: number;
  persistence?: {
    engine: string;
    snapshots: number;
    alerts: number;
    watchlist: number;
  };
  sseSubscribers?: number;
  timestamp: string;
}

export interface SearchResponse {
  query: string;
  attribution: 'Data by CoinGecko API';
  dataTier: DataSourceTier;
  items: RadarItem[];
}

export interface SingleRoundTripResponse {
  mint: string;
  attribution: 'Data by CoinGecko API';
  solPriceUsd: number;
  point: RoundTripPoint | null;
  verdict: string;
  evidenceStatus?: 'verified' | 'no_route' | 'upstream_error';
  buyOutAmountRaw: string | null;
  sellOutLamports: string | null;
  slippageBps: number;
  boundQuote?: {
    quoteId: string;
    routeFingerprint: string;
    exitVerdict: SwapGuardEnvelope['exitVerdict'];
    quoteIssuedAt: string;
    quoteExpiresAt: string;
  } | null;
  generatedAt: string;
}

export interface SwapPrepareResponse {
  status: 'unsigned_ready_for_mwa';
  unsignedTransactionBase64: string;
  lastValidBlockHeight: number;
  prioritizationFeeLamports: number | null;
  expectedOutAmountRaw: string;
  priceImpactPct: number;
  slippageBps: number;
  guardEnvelope: SwapGuardEnvelope;
  generatedAt: string;
}

export interface ServerWatchlistItem {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  minSurvivalScore: number;
  maxRtLossPct: number;
  maxWashScore: number;
  createdAt: string;
  updatedAt: string;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),
  getMainnetBenchmark: () => requestJson<MainnetBacktestReport>('/api/benchmark/mainnet'),
  getRadar: (tab: 'trending' | 'new' | 'liquid') =>
    requestJson<RadarResponse>(`/api/radar?tab=${tab}`),
  search: (q: string) => requestJson<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`),
  getTokenMri: (mint: string, timeframe: '5m' | '15m' | '1h' = '15m', signal?: AbortSignal) =>
    requestJson<TokenMriReport>(
      `/api/mri/${encodeURIComponent(mint)}?timeframe=${timeframe}`,
      signal ? { signal } : undefined
    ),
  getMriHistory: (mint: string, limit = 24, signal?: AbortSignal) =>
    requestJson<MriHistoryResponse>(
      `/api/mri/${encodeURIComponent(mint)}/history?limit=${limit}`,
      signal ? { signal } : undefined
    ),
  getWalletMri: (address: string) =>
    requestJson<WalletPortfolioMriReport>(`/api/wallet/${encodeURIComponent(address)}/mri`),
  evaluateGuardrail: (payload: {
    mint: string;
    tradeSizeSol: number;
    policy?: Partial<GuardrailPolicy>;
  }) =>
    requestJson<GuardrailEvaluationResult>('/api/guardrail/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSentinelAlerts: (limit = 25) =>
    requestJson<{ attribution: 'Data by CoinGecko API'; alerts: SentinelAnomalyAlert[] }>(
      `/api/sentinel/alerts?limit=${limit}`
    ),
  getWatchlist: () =>
    requestJson<{ attribution: 'Data by CoinGecko API'; items: ServerWatchlistItem[] }>(
      '/api/watchlist'
    ),
  upsertWatchlist: (item: {
    mint: string;
    symbol: string;
    name: string;
    imageUrl?: string | null;
    minSurvivalScore?: number;
    maxRtLossPct?: number;
    maxWashScore?: number;
  }) =>
    requestJson<{ status: string; item: ServerWatchlistItem }>('/api/watchlist', {
      method: 'POST',
      body: JSON.stringify(item),
    }),
  deleteWatchlist: (mint: string) =>
    requestJson<{ status: string; mint: string }>(`/api/watchlist/${encodeURIComponent(mint)}`, {
      method: 'DELETE',
    }),
  getSentinelStreamUrl: () => `${resolveApiBaseUrl()}/api/sentinel/stream`,
  quoteRoundTrip: (mint: string, sizeSol: number, slippageBps = 150) =>
    requestJson<SingleRoundTripResponse>(
      `/api/quote/roundtrip?mint=${encodeURIComponent(mint)}&sizeSol=${sizeSol}&slippageBps=${slippageBps}`
    ),
  prepareSwap: (payload: {
    userPublicKey: string;
    outputMint: string;
    sizeSol: number;
    slippageBps: number;
    quoteId?: string;
    expectedRouteFingerprint?: string;
  }) =>
    requestJson<SwapPrepareResponse>('/api/swap/prepare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
