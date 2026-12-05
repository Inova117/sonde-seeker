import { config as loadDotenv } from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DataSourceTier } from '@sonde/core';

// Load root .env if present (never fail if absent)
loadDotenv({ path: path.resolve(process.cwd(), '.env') });
loadDotenv({ path: path.resolve(process.cwd(), '../../.env') });

export interface AppConfig {
  port: number;
  host: string;
  corsOrigin: string;
  dbPath: string;
  mobileDistDir: string;
  coingeckoTier: DataSourceTier;
  coingeckoApiKey: string;
  coingeckoProBaseUrl: string;
  coingeckoPublicV3BaseUrl: string;
  coingeckoOnchainPublicBaseUrl: string;
  solanaRpcUrl: string;
  jupiterApiBaseUrl: string;
  preflightPayer: string;
  backtestDataPath: string;
}

function resolveTier(rawTier: string | undefined, apiKey: string): DataSourceTier {
  const normalized = (rawTier ?? '').trim().toLowerCase();
  if (normalized === 'pro' && apiKey.length > 0) return 'pro';
  if (normalized === 'demo' && apiKey.length > 0) return 'demo';
  if (apiKey.length > 0 && normalized === '') return 'pro';
  return 'public';
}

function resolveDefaultMobileDistDir(): string {
  const envDir = (process.env.MOBILE_DIST_DIR ?? '').trim();
  if (envDir) return path.resolve(envDir);

  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'apps/mobile/dist'),
    path.resolve(here, '../../mobile/dist'),
    path.resolve(here, '../../../mobile/dist'),
    path.resolve(process.cwd(), '../mobile/dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0]!;
}

export function loadConfig(): AppConfig {
  const apiKey = (process.env.COINGECKO_API_KEY ?? '').trim();
  const tier = resolveTier(process.env.COINGECKO_API_TIER, apiKey);

  return {
    port: Number(process.env.PORT ?? 8787),
    host: process.env.HOST ?? '0.0.0.0',
    corsOrigin: process.env.CORS_ORIGIN ?? '*',
    dbPath: (process.env.SONDE_DB_PATH ?? path.resolve(process.cwd(), 'data/sonde.sqlite')).trim(),
    mobileDistDir: resolveDefaultMobileDistDir(),
    coingeckoTier: tier,
    coingeckoApiKey: apiKey,
    coingeckoProBaseUrl: (process.env.COINGECKO_PRO_BASE_URL ?? 'https://pro-api.coingecko.com/api/v3').replace(/\/$/, ''),
    coingeckoPublicV3BaseUrl: (process.env.COINGECKO_PUBLIC_V3_BASE_URL ?? 'https://api.coingecko.com/api/v3').replace(/\/$/, ''),
    coingeckoOnchainPublicBaseUrl: (
      process.env.COINGECKO_ONCHAIN_PUBLIC_BASE_URL ?? 'https://api.geckoterminal.com/api/v2'
    ).replace(/\/$/, ''),
    solanaRpcUrl: (process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com').trim(),
    jupiterApiBaseUrl: (process.env.JUPITER_API_BASE_URL ?? 'https://lite-api.jup.ag/swap/v1').replace(/\/$/, ''),
    preflightPayer: (
      process.env.SONDE_PREFLIGHT_PAYER ?? '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY'
    ).trim(),
    backtestDataPath: (
      process.env.SONDE_BACKTEST_PATH ?? path.resolve(process.cwd(), 'data/mainnet-backtest.json')
    ).trim(),
  };
}
