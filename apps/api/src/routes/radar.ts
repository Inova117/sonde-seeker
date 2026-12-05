import type { Hono } from 'hono';
import type { AppDependencies } from '../server.js';

export function registerRadarRoutes(app: Hono, deps: AppDependencies): void {
  app.get('/api/health', async (c) => {
    const [slot, solPriceUsd] = await Promise.all([
      deps.solanaRpc.getCurrentSlot().catch(() => null),
      deps.coingecko.getSolPriceUsd().catch(() => null),
    ]);

    return c.json({
      status: 'ok',
      service: 'sonde-api',
      version: '2.1.0',
      attribution: 'Data by CoinGecko API',
      coingeckoTier: deps.config.coingeckoTier,
      solanaSlot: slot,
      solPriceUsd,
      cacheEntries: deps.cache.size(),
      persistence: {
        engine: 'node:sqlite (WAL)',
        ...deps.store.getStats(),
      },
      sseSubscribers: deps.bus.subscriberCount(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ready', (c) => {
    const dbReady = deps.store.ping();
    const shuttingDown = deps.isShuttingDown?.() ?? false;
    const ready = dbReady && !shuttingDown;
    return c.json(
      {
        ready,
        service: 'sonde-api',
        sqliteWal: dbReady ? 'ok' : 'unavailable',
        shuttingDown,
        timestamp: new Date().toISOString(),
      },
      ready ? 200 : 503
    );
  });

  app.get('/api/radar', async (c) => {
    const rawTab = c.req.query('tab') ?? 'trending';
    const tab = rawTab === 'new' || rawTab === 'liquid' ? rawTab : 'trending';
    try {
      const result = await deps.radarService.getRadar(tab);
      return c.json(result);
    } catch (err) {
      return c.json(
        {
          error: 'Failed to load Solana long-tail radar from CoinGecko API',
          detail: err instanceof Error ? err.message : 'Unknown error',
        },
        502
      );
    }
  });

  app.get('/api/search', async (c) => {
    const q = (c.req.query('q') ?? '').trim();
    if (q.length < 2) {
      return c.json({
        query: q,
        attribution: 'Data by CoinGecko API' as const,
        dataTier: deps.config.coingeckoTier,
        items: [],
      });
    }
    try {
      const result = await deps.radarService.search(q);
      return c.json(result);
    } catch (err) {
      return c.json(
        {
          error: 'Search failed',
          detail: err instanceof Error ? err.message : 'Unknown error',
        },
        502
      );
    }
  });
}
