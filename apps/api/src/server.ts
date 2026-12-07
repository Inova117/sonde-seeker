import crypto from 'node:crypto';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppConfig } from './config.js';
import { SwrCache } from './cache.js';
import { SondeStore } from './db/store.js';
import { logger } from './logger.js';
import { CoinGeckoClient } from './clients/coingecko.js';
import { SolanaRpcClient } from './clients/solanaRpc.js';
import { JupiterClient } from './clients/jupiter.js';
import { TxPreflightClient } from './clients/txPreflight.js';
import { RadarService } from './services/radarService.js';
import { MriService } from './services/mriService.js';
import { WalletMriService } from './services/walletMriService.js';
import { GuardrailService } from './services/guardrailService.js';
import { SwapGuardService } from './services/swapGuardService.js';
import { SentinelBus } from './services/sentinelBus.js';
import { registerRadarRoutes } from './routes/radar.js';
import { registerMriRoutes } from './routes/mri.js';
import { registerWalletRoutes } from './routes/wallet.js';
import { registerGuardrailRoutes } from './routes/guardrail.js';
import { registerSentinelRoutes } from './routes/sentinel.js';
import { registerStaticSpaMiddleware } from './middleware/staticApp.js';

export interface AppDependencies {
  config: AppConfig;
  cache: SwrCache;
  store: SondeStore;
  bus: SentinelBus;
  coingecko: CoinGeckoClient;
  solanaRpc: SolanaRpcClient;
  jupiter: JupiterClient;
  txPreflight: TxPreflightClient;
  radarService: RadarService;
  mriService: MriService;
  walletMriService: WalletMriService;
  guardrailService: GuardrailService;
  swapGuardService: SwapGuardService;
  isShuttingDown?: () => boolean;
}

export function createDependencies(config: AppConfig): AppDependencies {
  const cache = new SwrCache(500);
  const store = new SondeStore(config.dbPath);
  const bus = new SentinelBus();
  const coingecko = new CoinGeckoClient(config, cache);
  const solanaRpc = new SolanaRpcClient(config, cache);
  const jupiter = new JupiterClient(config, cache);
  const txPreflight = new TxPreflightClient(config, solanaRpc, jupiter, cache);
  const radarService = new RadarService(config, coingecko, store);
  const mriService = new MriService(config, coingecko, solanaRpc, jupiter, store, bus, txPreflight);
  const walletMriService = new WalletMriService(config, coingecko, solanaRpc, jupiter);
  const guardrailService = new GuardrailService(mriService);
  const swapGuardService = new SwapGuardService(jupiter, solanaRpc);
  return {
    config,
    cache,
    store,
    bus,
    coingecko,
    solanaRpc,
    jupiter,
    txPreflight,
    radarService,
    mriService,
    walletMriService,
    guardrailService,
    swapGuardService,
  };
}

export function createApp(deps: AppDependencies): Hono {
  const app = new Hono();

  app.use(
    '*',
    cors({
      origin: deps.config.corsOrigin,
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'X-Request-Id'],
      exposeHeaders: ['X-Request-Id'],
    })
  );

  // X-Request-Id correlation, security headers, and structured JSON request logging
  app.use('*', async (c, next) => {
    const requestId = c.req.header('x-request-id') || crypto.randomUUID();
    const start = performance.now();
    await next();
    c.header('X-Request-Id', requestId);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (c.req.path.startsWith('/api/') && process.env.NODE_ENV !== 'test') {
      logger.info('http_request', {
        requestId,
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        durationMs: Math.round(performance.now() - start),
      });
    }
  });

  registerRadarRoutes(app, deps);
  registerMriRoutes(app, deps);
  registerWalletRoutes(app, deps);
  registerGuardrailRoutes(app, deps);
  registerSentinelRoutes(app, deps);
  registerStaticSpaMiddleware(app, deps.config.mobileDistDir);

  return app;
}
