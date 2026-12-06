import fs from 'node:fs';
import path from 'node:path';
import type { Hono } from 'hono';
import { buildOpenApiSpec } from '../openapi.js';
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
      version: '2.2.0',
      attribution: 'Data by CoinGecko API',
      coingeckoTier: deps.config.coingeckoTier,
      solanaSlot: slot,
      solPriceUsd,
      cacheEntries: deps.cache.size(),
      circuitBreakers: {
        coingecko: deps.coingecko.circuitBreakerState,
        solanaRpc: deps.solanaRpc.circuitBreakerState,
      },
      persistence: {
        engine: 'node:sqlite (WAL)',
        ...deps.store.getStats(),
      },
      sseSubscribers: deps.bus.subscriberCount(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/benchmark/mainnet', (c) => {
    const candidates = [
      deps.config.backtestDataPath,
      path.resolve(process.cwd(), 'data/mainnet-backtest.json'),
      path.resolve(process.cwd(), '../../data/mainnet-backtest.json'),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
          return c.json({
            ...parsed,
            attribution: 'Data by CoinGecko API',
          });
        } catch {
          break;
        }
      }
    }
    return c.json(
      {
        error: 'Mainnet backtest dataset not generated yet',
        hint: 'Run pnpm run benchmark:mainnet to execute live empirical calibration.',
      },
      404
    );
  });

  app.get('/api/ready', (c) => {
    const dbReady = deps.store.ping();
    const shuttingDown = deps.isShuttingDown?.() ?? false;
    const ready = dbReady && !shuttingDown;
    const dbStats = dbReady ? deps.store.getStats() : null;
    return c.json(
      {
        ready,
        service: 'sonde-api',
        sqliteWal: dbReady ? 'ok' : 'unavailable',
        schemaVersion: dbStats?.schemaVersion ?? 0,
        ftsIndexedRows: dbStats?.ftsRows ?? 0,
        shuttingDown,
        caches: {
          swr: deps.cache.metrics(),
          coingeckoPools: deps.coingecko.poolCacheMetrics,
          solanaMints: deps.solanaRpc.mintCacheMetrics,
          radarRetries: deps.radarService.retryCacheMetrics,
        },
        timestamp: new Date().toISOString(),
      },
      ready ? 200 : 503
    );
  });

  app.get('/api/openapi.json', (c) => {
    return c.json(buildOpenApiSpec());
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
