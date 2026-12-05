import type { AppConfig } from '../config.js';
import { SlidingWindowLimiter } from '../cache.js';

export type CoinGeckoTarget = 'onchain' | 'v3';

/**
 * Low-level HTTP transport for CoinGecko API (Pro Onchain v3, Demo v3, and Public Onchain v2).
 * Handles tier-aware authentication headers, sliding-window pacing, and 429 retry/backoff.
 */
export class CoinGeckoHttp {
  private readonly config: AppConfig;
  private readonly limiter: SlidingWindowLimiter;

  constructor(config: AppConfig) {
    this.config = config;
    this.limiter = new SlidingWindowLimiter(
      config.coingeckoTier === 'pro' ? 180 : 20,
      60_000,
      config.coingeckoTier === 'pro' ? 25 : 950
    );
  }

  get onchainBaseUrl(): string {
    if (this.config.coingeckoTier === 'pro' && this.config.coingeckoApiKey) {
      return `${this.config.coingeckoProBaseUrl}/onchain`;
    }
    return this.config.coingeckoOnchainPublicBaseUrl;
  }

  get v3BaseUrl(): string {
    if (this.config.coingeckoTier === 'pro' && this.config.coingeckoApiKey) {
      return this.config.coingeckoProBaseUrl;
    }
    return this.config.coingeckoPublicV3BaseUrl;
  }

  private buildHeaders(target: CoinGeckoTarget): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'SONDE-Seeker-Terminal/2.0',
    };
    if (this.config.coingeckoTier === 'pro' && this.config.coingeckoApiKey) {
      headers['x-cg-pro-api-key'] = this.config.coingeckoApiKey;
    } else if (
      target === 'v3' &&
      this.config.coingeckoTier === 'demo' &&
      this.config.coingeckoApiKey
    ) {
      headers['x-cg-demo-api-key'] = this.config.coingeckoApiKey;
    }
    return headers;
  }

  async fetchJson<T>(url: string, target: CoinGeckoTarget): Promise<T> {
    const retryDelaysMs = [2000, 3500, 5000];
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      await this.limiter.acquire();
      const res = await fetch(url, {
        headers: this.buildHeaders(target),
        signal: AbortSignal.timeout(12_000),
      });

      if (res.status === 429 && attempt < retryDelaysMs.length) {
        const retryAfterSec = Number(res.headers.get('retry-after') ?? 0);
        const waitMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 8000)
            : retryDelaysMs[attempt]!;
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      if (!res.ok) {
        throw new Error(`CoinGecko API error ${res.status} for ${new URL(url).pathname}`);
      }

      return (await res.json()) as T;
    }

    throw new Error(`CoinGecko API rate-limited for ${new URL(url).pathname}`);
  }
}
