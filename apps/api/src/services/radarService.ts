import { SOL_MINT, type PoolSummary, type RadarItem, type RadarResponse } from '@sonde/core';
import type { AppConfig } from '../config.js';
import { BoundedLruCache } from '../cache.js';
import type { CoinGeckoClient } from '../clients/coingecko.js';
import type { SondeStore } from '../db/store.js';

function computeQuickSignals(pool: PoolSummary, nowMs: number): RadarItem {
  const turnover24h = pool.reserveUsd > 0 ? pool.volume24hUsd / pool.reserveUsd : 0;
  const totalTx = pool.buys24h + pool.sells24h;
  const buyPressurePct = totalTx > 0 ? Number(((pool.buys24h / totalTx) * 100).toFixed(1)) : null;

  let poolAgeHours: number | null = null;
  if (pool.poolCreatedAt) {
    const createdMs = Date.parse(pool.poolCreatedAt);
    if (Number.isFinite(createdMs) && createdMs <= nowMs) {
      poolAgeHours = Number(((nowMs - createdMs) / 3_600_000).toFixed(1));
    }
  }

  const quickSignals: RadarItem['quickSignals'] = [];

  if (pool.reserveUsd < 15_000) {
    quickSignals.push({ label: 'Thin Liq', tone: 'danger' });
  } else if (pool.reserveUsd >= 250_000) {
    quickSignals.push({ label: 'Deep Pool', tone: 'positive' });
  }

  if (turnover24h >= 8) {
    quickSignals.push({ label: `${turnover24h.toFixed(0)}x Churn`, tone: 'warning' });
  } else if (turnover24h >= 1.5 && pool.reserveUsd >= 50_000) {
    quickSignals.push({ label: 'Active Flow', tone: 'neutral' });
  }

  if (poolAgeHours !== null && poolAgeHours < 6) {
    quickSignals.push({ label: `${poolAgeHours.toFixed(1)}h New`, tone: 'warning' });
  }

  if (pool.coingeckoCoinId) {
    quickSignals.push({ label: 'CG Listed', tone: 'positive' });
  }

  return {
    pool,
    turnover24h: Number(turnover24h.toFixed(2)),
    buyPressurePct,
    poolAgeHours,
    quickSignals: quickSignals.slice(0, 3),
  };
}

function dedupeByBaseMint(pools: PoolSummary[]): PoolSummary[] {
  const bestByMint = new Map<string, PoolSummary>();
  for (const pool of pools) {
    if (!pool.baseMint || pool.baseMint === SOL_MINT) continue;
    const existing = bestByMint.get(pool.baseMint);
    if (!existing || pool.reserveUsd > existing.reserveUsd) {
      bestByMint.set(pool.baseMint, pool);
    }
  }
  return Array.from(bestByMint.values());
}

export class RadarService {
  private readonly backgroundRetryActive = new BoundedLruCache<string, number>(32, 30_000);

  constructor(
    private readonly config: AppConfig,
    private readonly coingecko: CoinGeckoClient,
    private readonly store?: SondeStore
  ) {}

  get retryCacheMetrics() {
    return this.backgroundRetryActive.metrics();
  }

  private async fetchLiveRadar(tab: 'trending' | 'new' | 'liquid'): Promise<RadarResponse> {
    const [solPriceUsd, rawPools] = await Promise.all([
      this.coingecko.getSolPriceUsd(),
      tab === 'trending'
        ? this.coingecko.getTrendingPools(1)
        : tab === 'new'
          ? this.coingecko.getNewPools(1)
          : this.coingecko.getTopPools(1),
    ]);

    let deduped = dedupeByBaseMint(rawPools);
    if (tab === 'liquid') {
      deduped = deduped
        .filter((p) => p.reserveUsd >= 50_000)
        .sort((a, b) => b.reserveUsd - a.reserveUsd);
    }

    const nowMs = Date.now();
    const response: RadarResponse = {
      tab,
      generatedAt: new Date(nowMs).toISOString(),
      attribution: 'Data by CoinGecko API',
      dataTier: this.config.coingeckoTier,
      solPriceUsd,
      cacheStatus: 'live',
      stale: false,
      items: deduped.slice(0, 20).map((p) => computeQuickSignals(p, nowMs)),
    };

    try {
      this.store?.saveRadarSnapshot(tab, response);
    } catch {
      // Never block serving live response if disk write fails
    }

    return response;
  }

  private scheduleBackgroundRefresh(tab: 'trending' | 'new' | 'liquid'): void {
    if (this.backgroundRetryActive.has(tab)) return;
    this.backgroundRetryActive.set(tab, Date.now());
    setTimeout(() => {
      this.fetchLiveRadar(tab)
        .catch(() => {
          // Keep cached snapshot until next retry
        })
        .finally(() => {
          this.backgroundRetryActive.delete(tab);
        });
    }, 6_000).unref();
  }

  async getRadar(tab: 'trending' | 'new' | 'liquid'): Promise<RadarResponse> {
    try {
      return await this.fetchLiveRadar(tab);
    } catch (err) {
      // Zero-500 resilience: fall back cleanly to last real persisted CoinGecko SQLite snapshot
      const cached = this.store?.getLatestRadarSnapshot(tab);
      if (cached && cached.response.items.length > 0) {
        this.scheduleBackgroundRefresh(tab);
        return {
          ...cached.response,
          attribution: 'Data by CoinGecko API',
          cacheStatus: 'cached_snapshot',
          stale: true,
          cachedAt: cached.fetchedAt,
        };
      }
      throw err;
    }
  }

  async search(query: string): Promise<{
    query: string;
    attribution: 'Data by CoinGecko API';
    dataTier: AppConfig['coingeckoTier'];
    items: RadarItem[];
  }> {
    const rawPools = await this.coingecko.searchPools(query);
    const deduped = dedupeByBaseMint(rawPools);
    const nowMs = Date.now();
    return {
      query,
      attribution: 'Data by CoinGecko API',
      dataTier: this.config.coingeckoTier,
      items: deduped.slice(0, 15).map((p) => computeQuickSignals(p, nowMs)),
    };
  }
}
