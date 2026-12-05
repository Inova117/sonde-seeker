import { serve } from '@hono/node-server';
import { loadConfig } from './config.js';
import { logger } from './logger.js';
import { createApp, createDependencies } from './server.js';

let shuttingDown = false;
const config = loadConfig();
const deps = createDependencies(config);
deps.isShuttingDown = () => shuttingDown;
const app = createApp(deps);

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: config.host,
  },
  (info) => {
    logger.info('server_started', {
      url: `http://${info.address}:${info.port}`,
      coingeckoTier: config.coingeckoTier,
      rpcHost: new URL(config.solanaRpcUrl).hostname,
      dbPath: config.dbPath,
    });
  }
);

function gracefulShutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('shutdown_initiated', { signal });

  // 1. Close active Sentinel SSE connections cleanly so HTTP server drains immediately
  deps.bus.closeAll();

  const forceTimer = setTimeout(() => {
    logger.warn('shutdown_forced_timeout', { signal });
    deps.store.checkpointAndClose();
    process.exit(1);
  }, 8_000);
  forceTimer.unref();

  // 2. Stop accepting new connections, then WAL-checkpoint and close SQLite
  server.close(() => {
    deps.store.checkpointAndClose();
    clearTimeout(forceTimer);
    logger.info('shutdown_complete', { signal });
    process.exit(0);
  });
}

process.once('SIGINT', () => gracefulShutdown('SIGINT'));
process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
