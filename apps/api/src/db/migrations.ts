import type { DatabaseSync } from 'node:sqlite';
import { SQLITE_SCHEMA_SQL } from './schema.js';

export interface FtsSearchHit {
  kind: 'snapshot' | 'alert';
  mint: string;
  symbol: string;
  title: string;
  detail: string;
  verdict: string;
  createdAt: string;
}

interface MigrationDef {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: MigrationDef[] = [
  {
    version: 1,
    name: 'v1_core_tables_and_composite_indexes',
    sql: `
      ${SQLITE_SCHEMA_SQL}
      CREATE INDEX IF NOT EXISTS idx_mri_snapshots_created
        ON mri_snapshots (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_mri_report_cache_fetched
        ON mri_report_cache (fetched_at DESC);
    `,
  },
  {
    version: 2,
    name: 'v2_fts5_history_search',
    sql: `
      CREATE VIRTUAL TABLE IF NOT EXISTS sonde_history_fts USING fts5(
        kind UNINDEXED,
        mint,
        symbol,
        title,
        detail,
        verdict,
        created_at UNINDEXED
      );

      CREATE TRIGGER IF NOT EXISTS trg_snapshots_fts_insert
      AFTER INSERT ON mri_snapshots
      BEGIN
        INSERT INTO sonde_history_fts (kind, mint, symbol, title, detail, verdict, created_at)
        VALUES (
          'snapshot',
          NEW.mint,
          NEW.symbol,
          NEW.symbol || ' MRI ' || NEW.survival_score || '/100',
          'Liq $' || CAST(ROUND(NEW.liquidity_usd) AS TEXT) || ' WBI ' || CAST(NEW.wash_score AS TEXT),
          NEW.verdict,
          NEW.created_at
        );
      END;

      CREATE TRIGGER IF NOT EXISTS trg_alerts_fts_insert
      AFTER INSERT ON anomaly_alerts
      BEGIN
        INSERT INTO sonde_history_fts (kind, mint, symbol, title, detail, verdict, created_at)
        VALUES (
          'alert',
          NEW.mint,
          NEW.symbol,
          NEW.title,
          NEW.detail,
          NEW.severity,
          NEW.created_at
        );
      END;
    `,
  },
];

/**
 * Runs versioned, idempotent SQLite migrations tracked in `schema_migrations`.
 */
export function runSqliteMigrations(db: DatabaseSync): number {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations')
    .all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const mig of MIGRATIONS) {
    if (applied.has(mig.version)) continue;
    db.exec(mig.sql);
    if (mig.version === 2) {
      rebuildFtsIndex(db);
    }
    insertMigration.run(mig.version, mig.name, new Date().toISOString());
    applied.add(mig.version);
  }

  return Math.max(0, ...applied);
}

/**
 * Rebuilds the SQLite FTS5 virtual table cleanly from live snapshots & alerts
 * (called on initial v2 backfill and after bulk retention pruning).
 */
export function rebuildFtsIndex(db: DatabaseSync): void {
  db.exec(`
    DELETE FROM sonde_history_fts;

    INSERT INTO sonde_history_fts (kind, mint, symbol, title, detail, verdict, created_at)
    SELECT
      'snapshot',
      mint,
      symbol,
      symbol || ' MRI ' || survival_score || '/100',
      'Liq $' || CAST(ROUND(liquidity_usd) AS TEXT) || ' WBI ' || CAST(wash_score AS TEXT),
      verdict,
      created_at
    FROM mri_snapshots;

    INSERT INTO sonde_history_fts (kind, mint, symbol, title, detail, verdict, created_at)
    SELECT
      'alert',
      mint,
      symbol,
      title,
      detail,
      severity,
      created_at
    FROM anomaly_alerts;
  `);
}

export function queryHistoryFts(
  db: DatabaseSync,
  rawQuery: string,
  limit = 25
): FtsSearchHit[] {
  const tokens = rawQuery
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter((t) => t.length >= 2)
    .slice(0, 6);
  if (tokens.length === 0) return [];

  const ftsQuery = tokens.map((t) => `"${t}"*`).join(' AND ');
  const safeLimit = Math.max(1, Math.min(50, limit));
  try {
    const rows = db
      .prepare(
        `SELECT kind, mint, symbol, title, detail, verdict, created_at
         FROM sonde_history_fts
         WHERE sonde_history_fts MATCH ?
         ORDER BY rank
         LIMIT ?`
      )
      .all(ftsQuery, safeLimit) as Array<{
      kind: 'snapshot' | 'alert';
      mint: string;
      symbol: string;
      title: string;
      detail: string;
      verdict: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      kind: r.kind,
      mint: r.mint,
      symbol: r.symbol,
      title: r.title,
      detail: r.detail,
      verdict: r.verdict,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

export function runRetentionPrune(
  db: DatabaseSync,
  retentionDays: number,
  maxTotalAlerts: number
): { deletedSnapshots: number; deletedAlerts: number } {
  const cutoffIso = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
  const snapRes = db
    .prepare('DELETE FROM mri_snapshots WHERE created_at < ?')
    .run(cutoffIso);
  const alertRes = db
    .prepare('DELETE FROM anomaly_alerts WHERE created_at < ?')
    .run(cutoffIso);
  const trimAlerts = db
    .prepare(
      `DELETE FROM anomaly_alerts WHERE id NOT IN (
        SELECT id FROM anomaly_alerts ORDER BY created_at DESC, id DESC LIMIT ?
      )`
    )
    .run(maxTotalAlerts);

  const deletedSnapshots = Number(snapRes.changes ?? 0);
  const deletedAlerts = Number(alertRes.changes ?? 0) + Number(trimAlerts.changes ?? 0);
  if (deletedSnapshots > 0 || deletedAlerts > 0) {
    rebuildFtsIndex(db);
  }
  return { deletedSnapshots, deletedAlerts };
}
