import type { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { AppDependencies } from '../server.js';
import { mintSchema, SOLANA_ADDRESS_REGEX, watchlistUpsertSchema } from './validation.js';

export function registerSentinelRoutes(app: Hono, deps: AppDependencies): void {
  app.get('/api/sentinel/stream', (c) => {
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        event: 'connected',
        data: JSON.stringify({
          status: 'live',
          attribution: 'Data by CoinGecko API',
          recentAlerts: deps.store.listAlerts({ limit: 10 }),
          timestamp: new Date().toISOString(),
        }),
      });

      const unsubscribe = deps.bus.subscribe((evt) => {
        void stream.writeSSE({
          event: evt.type,
          data: JSON.stringify(evt.payload),
        });
      });

      const heartbeat = setInterval(() => {
        void stream.writeSSE({
          event: 'heartbeat',
          data: JSON.stringify({ timestamp: new Date().toISOString() }),
        });
      }, 20_000);

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearInterval(heartbeat);
          unsubscribe();
          unregisterClose();
          resolve();
        };
        const unregisterClose = deps.bus.registerStreamClose(finish);
        stream.onAbort(finish);
      });
    });
  });

  app.get('/api/sentinel/alerts', (c) => {
    const limit = Math.max(1, Math.min(100, Number(c.req.query('limit') ?? 30) || 30));
    const mintParam = c.req.query('mint');
    if (mintParam && !SOLANA_ADDRESS_REGEX.test(mintParam)) {
      return c.json({ error: 'Invalid Solana mint filter' }, 400);
    }
    return c.json({
      attribution: 'Data by CoinGecko API',
      alerts: deps.store.listAlerts({ mint: mintParam || undefined, limit }),
    });
  });

  app.get('/api/sentinel/search', (c) => {
    const q = (c.req.query('q') ?? '').trim();
    const limit = Math.max(1, Math.min(50, Number(c.req.query('limit') ?? 25) || 25));
    if (q.length < 2) {
      return c.json({
        query: q,
        attribution: 'Data by CoinGecko API',
        engine: 'sqlite-fts5',
        hits: [],
      });
    }
    return c.json({
      query: q,
      attribution: 'Data by CoinGecko API',
      engine: 'sqlite-fts5',
      hits: deps.store.searchHistoryFts(q, limit),
    });
  });

  app.get('/api/watchlist', (c) => {
    return c.json({
      attribution: 'Data by CoinGecko API',
      items: deps.store.listWatchlist(),
    });
  });

  app.post('/api/watchlist', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON request body' }, 400);
    }
    const parsed = watchlistUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: 'Invalid watchlist payload', detail: parsed.error.issues[0]?.message },
        400
      );
    }
    const item = deps.store.upsertWatchlist(parsed.data);
    return c.json({ status: 'saved', item }, 201);
  });

  app.delete('/api/watchlist/:mint', (c) => {
    const mintParse = mintSchema.safeParse(c.req.param('mint'));
    if (!mintParse.success) {
      return c.json({ error: 'Invalid Solana mint address' }, 400);
    }
    const deleted = deps.store.removeWatchlist(mintParse.data);
    return c.json({ status: deleted ? 'deleted' : 'not_found', mint: mintParse.data });
  });
}
