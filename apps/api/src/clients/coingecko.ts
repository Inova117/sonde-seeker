import type { OhlcvCandle, PoolSummary, PoolTrade, TokenMetadata } from '@sonde/core';
import type { AppConfig } from '../config.js';
import { BoundedLruCache, type SwrCache } from '../cache.js';
import { CoinGeckoHttp } from './coingeckoHttp.js';
import {
  mapFallbackTokenFromPools,
  mapOhlcvList,
  mapOnchainTokenMetadata,
  mapRawPools,
  mapRawTrades,
  mapV3ContractToken,
  toNullableNum,
  toNum,
  type IncludedEntity,
  type RawPoolResource,
  type RawTradeResource,
  type RawV3ContractResponse,
} from './coingeckoMappers.js';

interface PoolListPayload {
  data?: RawPoolResource[];
  included?: IncludedEntity[];
}

export class CoinGeckoClient {
  private readonly http: CoinGeckoHttp;
  private readonly cache: SwrCache;
  private readonly knownPoolsByMint = new BoundedLruCache<string, PoolSummary[]>(250, 10 * 60_000);

  constructor(config: AppConfig, cache: SwrCache) {
    this.http = new CoinGeckoHttp(config);
    this.cache = cache;
  }

  get circuitBreakerState() {
    return this.http.circuitBreakerState;
  }

  get poolCacheMetrics() {
    return this.knownPoolsByMint.metrics();
  }

  private rememberPools(pools: PoolSummary[]): void {
    for (const pool of pools) {
      if (!pool.baseMint) continue;
      const existing = this.knownPoolsByMint.get(pool.baseMint) ?? [];
      const filtered = existing.filter((p) => p.poolAddress !== pool.poolAddress);
      filtered.push(pool);
      filtered.sort((a, b) => b.reserveUsd - a.reserveUsd);
      this.knownPoolsByMint.set(pool.baseMint, filtered.slice(0, 8));
    }
  }

  async getSolPriceUsd(): Promise<number> {
    return this.cache.getOrLoad('cg:sol_price_usd', 30_000, 300_000, async () => {
      try {
        const data = await this.http.fetchJson<{ solana?: { usd?: number } }>(
          `${this.http.v3BaseUrl}/simple/price?ids=solana&vs_currencies=usd`,
          'v3'
        );
        const price = data.solana?.usd;
        if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
          return price;
        }
      } catch {
        // Fall through to CoinGecko Onchain wrapped SOL endpoint
      }

      const fallback = await this.http.fetchJson<{ data?: { attributes?: { price_usd?: string } } }>(
        `${this.http.onchainBaseUrl}/networks/solana/tokens/So11111111111111111111111111111111111111112`,
        'onchain'
      );
      const onchainPrice = toNum(fallback.data?.attributes?.price_usd, 0);
      if (onchainPrice <= 0) {
        throw new Error('Unable to fetch live SOL/USD price from CoinGecko API');
      }
      return onchainPrice;
    });
  }

  private async fetchPoolList(cacheKey: string, freshMs: number, staleMs: number, path: string): Promise<PoolSummary[]> {
    return this.cache.getOrLoad(cacheKey, freshMs, staleMs, async () => {
      const payload = await this.http.fetchJson<PoolListPayload>(
        `${this.http.onchainBaseUrl}${path}`,
        'onchain'
      );
      const mapped = mapRawPools(payload.data ?? [], payload.included ?? []);
      this.rememberPools(mapped);
      return mapped;
    });
  }

  getTrendingPools(page = 1): Promise<PoolSummary[]> {
    return this.fetchPoolList(
      `cg:trending:${page}`,
      25_000,
      180_000,
      `/networks/solana/trending_pools?include=base_token,quote_token,dex&page=${page}`
    );
  }

  getNewPools(page = 1): Promise<PoolSummary[]> {
    return this.fetchPoolList(
      `cg:new_pools:${page}`,
      20_000,
      120_000,
      `/networks/solana/new_pools?include=base_token,quote_token,dex&page=${page}`
    );
  }

  getTopPools(page = 1): Promise<PoolSummary[]> {
    return this.fetchPoolList(
      `cg:top_pools:${page}`,
      45_000,
      300_000,
      `/networks/solana/pools?include=base_token,quote_token,dex&page=${page}&sort=h24_volume_usd_desc`
    );
  }

  async searchPools(query: string): Promise<PoolSummary[]> {
    const clean = query.trim();
    if (!clean) return [];
    const encoded = encodeURIComponent(clean);
    return this.fetchPoolList(
      `cg:search:${clean.toLowerCase()}`,
      30_000,
      120_000,
      `/search/pools?query=${encoded}&network=solana&include=base_token,quote_token,dex&page=1`
    );
  }

  async getTokenWithPools(mint: string): Promise<{ token: TokenMetadata; pools: PoolSummary[] }> {
    return this.cache.getOrLoad(`cg:token_full:${mint}`, 25_000, 180_000, async () => {
      try {
        const [tokenRes, infoRes] = await Promise.all([
          this.http.fetchJson<{ data: { attributes: Record<string, unknown> }; included?: IncludedEntity[] }>(
            `${this.http.onchainBaseUrl}/networks/solana/tokens/${mint}?include=top_pools`,
            'onchain'
          ),
          this.http
            .fetchJson<{ data: { attributes: Record<string, unknown> } }>(
              `${this.http.onchainBaseUrl}/networks/solana/tokens/${mint}/info`,
              'onchain'
            )
            .catch(() => null),
        ]);

        const t = tokenRes.data?.attributes ?? {};
        const info = infoRes?.data?.attributes ?? {};
        const token = mapOnchainTokenMetadata(mint, t, info);

        const includedPools = (tokenRes.included ?? []).filter(
          (e): e is IncludedEntity & RawPoolResource => e.type === 'pool' && Boolean(e.attributes)
        );
        const syntheticIncluded: IncludedEntity = {
          id: `solana_${mint}`,
          type: 'token',
          attributes: {
            address: mint,
            name: token.name,
            symbol: token.symbol,
            image_url: token.imageUrl,
            coingecko_coin_id: token.coingeckoCoinId,
          },
        };

        let pools = mapRawPools(includedPools, [syntheticIncluded]);
        if (pools.length === 0) {
          const poolsRes = await this.http
            .fetchJson<PoolListPayload>(
              `${this.http.onchainBaseUrl}/networks/solana/tokens/${mint}/pools?include=base_token,quote_token,dex&page=1`,
              'onchain'
            )
            .catch(() => ({ data: [], included: [] }));
          pools = mapRawPools(poolsRes.data ?? [], poolsRes.included ?? []);
        }

        this.rememberPools(pools);
        return { token, pools };
      } catch (err) {
        const cachedPools = this.knownPoolsByMint.get(mint);
        if (cachedPools && cachedPools.length > 0) {
          return { token: mapFallbackTokenFromPools(mint, cachedPools), pools: cachedPools };
        }

        // Secondary CoinGecko v3 contract lookup (independent rate-limit bucket)
        try {
          const v3Coin = await this.http.fetchJson<RawV3ContractResponse>(
            `${this.http.v3BaseUrl}/coins/solana/contract/${mint}?localization=false&tickers=false&community_data=false&developer_data=false`,
            'v3'
          );
          return { token: mapV3ContractToken(mint, v3Coin), pools: [] };
        } catch {
          throw err;
        }
      }
    });
  }

  async getPoolOhlcv(
    poolAddress: string,
    timeframe: '5m' | '15m' | '1h' = '15m',
    limit = 64
  ): Promise<OhlcvCandle[]> {
    const pathTf = timeframe === '1h' ? 'hour' : 'minute';
    const aggregate = timeframe === '5m' ? 5 : timeframe === '15m' ? 15 : 1;

    return this.cache.getOrLoad(`cg:ohlcv:${poolAddress}:${timeframe}:${limit}`, 25_000, 180_000, async () => {
      const payload = await this.http.fetchJson<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
        `${this.http.onchainBaseUrl}/networks/solana/pools/${poolAddress}/ohlcv/${pathTf}?aggregate=${aggregate}&limit=${limit}`,
        'onchain'
      );
      return mapOhlcvList(payload.data?.attributes?.ohlcv_list ?? []);
    });
  }

  async getPoolTrades(poolAddress: string): Promise<PoolTrade[]> {
    return this.cache.getOrLoad(`cg:trades:${poolAddress}`, 15_000, 90_000, async () => {
      const payload = await this.http.fetchJson<{ data?: RawTradeResource[] }>(
        `${this.http.onchainBaseUrl}/networks/solana/pools/${poolAddress}/trades`,
        'onchain'
      );
      return mapRawTrades(payload.data ?? []);
    });
  }

  async getBatchTokensMetadata(
    mints: string[]
  ): Promise<
    Map<string, { symbol: string; name: string; imageUrl: string | null; priceUsd: number | null }>
  > {
    const unique = Array.from(new Set(mints)).slice(0, 30);
    const result = new Map<
      string,
      { symbol: string; name: string; imageUrl: string | null; priceUsd: number | null }
    >();
    if (unique.length === 0) return result;

    const key = `cg:multi:${unique.slice().sort().join(',')}`;
    const list = await this.cache.getOrLoad(key, 30_000, 180_000, async () => {
      try {
        const payload = await this.http.fetchJson<{
          data?: Array<{
            attributes?: {
              address?: string;
              symbol?: string;
              name?: string;
              image_url?: string | null;
              price_usd?: string | null;
            };
          }>;
        }>(`${this.http.onchainBaseUrl}/networks/solana/tokens/multi/${unique.join(',')}`, 'onchain');

        return (payload.data ?? []).map((entry) => {
          const a = entry.attributes ?? {};
          const rawImg = typeof a.image_url === 'string' ? a.image_url : null;
          return {
            mint: a.address ?? '',
            symbol: a.symbol ?? 'TOKEN',
            name: a.name ?? a.symbol ?? 'Unknown Token',
            imageUrl: rawImg && rawImg !== 'missing.png' ? rawImg : null,
            priceUsd: toNullableNum(a.price_usd),
          };
        });
      } catch {
        try {
          const v3 = await this.http.fetchJson<Record<string, { usd?: number }>>(
            `${this.http.v3BaseUrl}/simple/token_price/solana?contract_addresses=${encodeURIComponent(unique.join(','))}&vs_currencies=usd`,
            'v3'
          );
          return unique.map((mint) => ({
            mint,
            symbol: mint.slice(0, 4).toUpperCase(),
            name: `Solana Token (${mint.slice(0, 6)}…)`,
            imageUrl: null,
            priceUsd: toNullableNum(v3[mint]?.usd ?? v3[mint.toLowerCase()]?.usd),
          }));
        } catch {
          return [];
        }
      }
    });

    for (const item of list) {
      if (item.mint) {
        result.set(item.mint, {
          symbol: item.symbol,
          name: item.name,
          imageUrl: item.imageUrl,
          priceUsd: item.priceUsd,
        });
      }
    }
    return result;
  }
}
