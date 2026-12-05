import type {
  MriSnapshotRecord,
  SentinelAnomalyAlert,
  SurvivalVerdict,
} from '@sonde/core';

export interface PersistedWatchlistItem {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  minSurvivalScore: number;
  maxRtLossPct: number;
  maxWashScore: number;
  createdAt: string;
  updatedAt: string;
  latestSnapshot?: MriSnapshotRecord | null;
}

export interface SnapshotRow {
  id: number;
  mint: string;
  symbol: string;
  survival_score: number;
  verdict: string;
  liquidity_usd: number;
  wash_score: number;
  rt_loss_1sol_pct: number | null;
  price_usd: number;
  mint_authority_active: number | null;
  freeze_authority_active: number | null;
  has_permanent_delegate: number;
  receipt_sha256: string;
  created_at: string;
}

export interface AlertRow {
  id: number;
  mint: string;
  symbol: string;
  alert_type: string;
  severity: string;
  title: string;
  detail: string;
  delta_value: number;
  created_at: string;
}

export interface WatchlistRow {
  mint: string;
  symbol: string;
  name: string;
  image_url: string | null;
  min_survival_score: number;
  max_rt_loss_pct: number;
  max_wash_score: number;
  created_at: string;
  updated_at: string;
}

export const SQLITE_SCHEMA_SQL = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 3000;

  CREATE TABLE IF NOT EXISTS mri_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mint TEXT NOT NULL,
    symbol TEXT NOT NULL,
    survival_score INTEGER NOT NULL,
    verdict TEXT NOT NULL,
    liquidity_usd REAL NOT NULL,
    wash_score INTEGER NOT NULL,
    rt_loss_1sol_pct REAL,
    price_usd REAL NOT NULL,
    mint_authority_active INTEGER,
    freeze_authority_active INTEGER,
    has_permanent_delegate INTEGER NOT NULL DEFAULT 0,
    receipt_sha256 TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_mri_snapshots_mint_created
    ON mri_snapshots (mint, created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_mri_snapshots_receipt
    ON mri_snapshots (receipt_sha256);

  CREATE TABLE IF NOT EXISTS watchlist_entries (
    mint TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    name TEXT NOT NULL,
    image_url TEXT,
    min_survival_score INTEGER NOT NULL DEFAULT 55,
    max_rt_loss_pct REAL NOT NULL DEFAULT 5.0,
    max_wash_score INTEGER NOT NULL DEFAULT 65,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_watchlist_updated ON watchlist_entries (updated_at DESC);

  CREATE TABLE IF NOT EXISTS anomaly_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mint TEXT NOT NULL,
    symbol TEXT NOT NULL,
    alert_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    delta_value REAL NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_anomaly_alerts_created
    ON anomaly_alerts (created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_anomaly_alerts_mint
    ON anomaly_alerts (mint, created_at DESC, id DESC);

  CREATE TABLE IF NOT EXISTS radar_snapshots (
    tab TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS mri_report_cache (
    mint TEXT PRIMARY KEY,
    report_json TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );
`;

export function mapSnapshotRow(row: SnapshotRow): MriSnapshotRecord {
  return {
    id: row.id,
    mint: row.mint,
    symbol: row.symbol,
    survivalScore: row.survival_score,
    verdict: row.verdict as SurvivalVerdict,
    liquidityUsd: row.liquidity_usd,
    washScore: row.wash_score,
    referenceLoss1SolPct: row.rt_loss_1sol_pct,
    priceUsd: row.price_usd,
    mintAuthorityActive: row.mint_authority_active === null ? null : row.mint_authority_active === 1,
    freezeAuthorityActive:
      row.freeze_authority_active === null ? null : row.freeze_authority_active === 1,
    hasPermanentDelegate: row.has_permanent_delegate === 1,
    receiptSha256: row.receipt_sha256,
    createdAt: row.created_at,
  };
}

export function mapAlertRow(row: AlertRow): SentinelAnomalyAlert {
  return {
    id: row.id,
    mint: row.mint,
    symbol: row.symbol,
    alertType: row.alert_type as SentinelAnomalyAlert['alertType'],
    severity: row.severity as SentinelAnomalyAlert['severity'],
    title: row.title,
    detail: row.detail,
    deltaValue: row.delta_value,
    createdAt: row.created_at,
  };
}
