import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync as DatabaseSyncType, StatementSync } from 'node:sqlite';
import {
  computeMriDrift,
  type MriDriftSummary,
  type MriSnapshotRecord,
  type RadarResponse,
  type SentinelAnomalyAlert,
  type TokenMriReport,
} from '@sonde/core';
import {
  mapAlertRow,
  mapSnapshotRow,
  type AlertRow,
  type PersistedWatchlistItem,
  type SnapshotRow,
  type WatchlistRow,
} from './schema.js';
import {
  queryHistoryFts,
  runRetentionPrune,
  runSqliteMigrations,
  type FtsSearchHit,
} from './migrations.js';

export type { FtsSearchHit } from './migrations.js';
export type { PersistedWatchlistItem } from './schema.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

/**
 * Production SQLite WAL persistence with reusable prepared statements, explicit indexes,
 * bounded retention pruning, health ping, and graceful WAL checkpointing.
 */
export class SondeStore {
  private readonly db: DatabaseSyncType;
  public readonly dbPath: string;
  private readonly maxSnapshotsPerMint: number;
  private readonly maxTotalAlerts: number;
  private readonly retentionDays: number;
  private readonly schemaVersion: number;
  private readonly pruneTimer: ReturnType<typeof setInterval> | null;
  private closed = false;

  private readonly stmtLatestSnapshot: StatementSync;
  private readonly stmtInsertSnapshot: StatementSync;
  private readonly stmtHistory: StatementSync;
  private readonly stmtInsertAlert: StatementSync;
  private readonly stmtAlertsByMint: StatementSync;
  private readonly stmtAlertsAll: StatementSync;
  private readonly stmtPruneMintSnapshots: StatementSync;
  private readonly stmtPruneAlerts: StatementSync;
  private readonly stmtSaveRadar: StatementSync;
  private readonly stmtGetRadar: StatementSync;
  private readonly stmtSaveMriCache: StatementSync;
  private readonly stmtGetMriCache: StatementSync;

  constructor(
    dbPath: string,
    opts: { maxSnapshotsPerMint?: number; maxTotalAlerts?: number; retentionDays?: number } = {}
  ) {
    this.dbPath = dbPath;
    this.maxSnapshotsPerMint = opts.maxSnapshotsPerMint ?? 120;
    this.maxTotalAlerts = opts.maxTotalAlerts ?? 500;
    this.retentionDays = opts.retentionDays ?? 14;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.schemaVersion = runSqliteMigrations(this.db);

    // 24/7 automatic retention pruning (unref'd so it never blocks process exit)
    this.pruneTimer =
      dbPath !== ':memory:'
        ? setInterval(() => {
            try {
              this.pruneOldSnapshots();
            } catch {
              // background maintenance never crashes server
            }
          }, 30 * 60_000)
        : null;
    this.pruneTimer?.unref();

    this.stmtLatestSnapshot = this.db.prepare(
      'SELECT * FROM mri_snapshots WHERE mint = ? ORDER BY created_at DESC, id DESC LIMIT 1'
    );
    this.stmtInsertSnapshot = this.db.prepare(
      `INSERT INTO mri_snapshots (
        mint, symbol, survival_score, verdict, liquidity_usd, wash_score,
        rt_loss_1sol_pct, price_usd, mint_authority_active, freeze_authority_active,
        has_permanent_delegate, receipt_sha256, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    this.stmtHistory = this.db.prepare(
      'SELECT * FROM mri_snapshots WHERE mint = ? ORDER BY created_at DESC, id DESC LIMIT ?'
    );
    this.stmtInsertAlert = this.db.prepare(
      `INSERT INTO anomaly_alerts (
        mint, symbol, alert_type, severity, title, detail, delta_value, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    this.stmtAlertsByMint = this.db.prepare(
      'SELECT * FROM anomaly_alerts WHERE mint = ? ORDER BY created_at DESC, id DESC LIMIT ?'
    );
    this.stmtAlertsAll = this.db.prepare(
      'SELECT * FROM anomaly_alerts ORDER BY created_at DESC, id DESC LIMIT ?'
    );
    this.stmtPruneMintSnapshots = this.db.prepare(
      `DELETE FROM mri_snapshots WHERE mint = ? AND id NOT IN (
        SELECT id FROM mri_snapshots WHERE mint = ? ORDER BY created_at DESC, id DESC LIMIT ?
      )`
    );
    this.stmtPruneAlerts = this.db.prepare(
      `DELETE FROM anomaly_alerts WHERE id NOT IN (
        SELECT id FROM anomaly_alerts ORDER BY created_at DESC, id DESC LIMIT ?
      )`
    );
    this.stmtSaveRadar = this.db.prepare(
      `INSERT INTO radar_snapshots (tab, payload_json, fetched_at)
       VALUES (?, ?, ?)
       ON CONFLICT(tab) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at`
    );
    this.stmtGetRadar = this.db.prepare(
      'SELECT payload_json, fetched_at FROM radar_snapshots WHERE tab = ?'
    );
    this.stmtSaveMriCache = this.db.prepare(
      `INSERT INTO mri_report_cache (mint, report_json, fetched_at)
       VALUES (?, ?, ?)
       ON CONFLICT(mint) DO UPDATE SET report_json = excluded.report_json, fetched_at = excluded.fetched_at`
    );
    this.stmtGetMriCache = this.db.prepare(
      'SELECT report_json, fetched_at FROM mri_report_cache WHERE mint = ?'
    );
  }

  ping(): boolean {
    if (this.closed) return false;
    try {
      const row = this.db.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
      return row?.ok === 1;
    } catch {
      return false;
    }
  }

  getLatestSnapshot(mint: string): MriSnapshotRecord | null {
    const row = this.stmtLatestSnapshot.get(mint) as SnapshotRow | undefined;
    return row ? mapSnapshotRow(row) : null;
  }

  recordMriSnapshot(
    snapshot: Omit<MriSnapshotRecord, 'id'>
  ): { saved: MriSnapshotRecord; drift: MriDriftSummary | null; newAlerts: SentinelAnomalyAlert[] } {
    const previous = this.getLatestSnapshot(snapshot.mint);
    const res = this.stmtInsertSnapshot.run(
      snapshot.mint,
      snapshot.symbol,
      snapshot.survivalScore,
      snapshot.verdict,
      snapshot.liquidityUsd,
      snapshot.washScore,
      snapshot.referenceLoss1SolPct,
      snapshot.priceUsd,
      snapshot.mintAuthorityActive === null ? null : snapshot.mintAuthorityActive ? 1 : 0,
      snapshot.freezeAuthorityActive === null ? null : snapshot.freezeAuthorityActive ? 1 : 0,
      snapshot.hasPermanentDelegate ? 1 : 0,
      snapshot.receiptSha256,
      snapshot.createdAt
    );

    const saved: MriSnapshotRecord = { ...snapshot, id: Number(res.lastInsertRowid) };
    this.stmtPruneMintSnapshots.run(snapshot.mint, snapshot.mint, this.maxSnapshotsPerMint);

    if (!previous) {
      return { saved, drift: null, newAlerts: [] };
    }

    const drift = computeMriDrift(previous, saved);
    const savedAlerts: SentinelAnomalyAlert[] = [];
    for (const alert of drift.triggeredAlerts) {
      const aRes = this.stmtInsertAlert.run(
        alert.mint,
        alert.symbol,
        alert.alertType,
        alert.severity,
        alert.title,
        alert.detail,
        alert.deltaValue,
        alert.createdAt
      );
      savedAlerts.push({ ...alert, id: Number(aRes.lastInsertRowid) });
    }

    if (savedAlerts.length > 0) {
      this.stmtPruneAlerts.run(this.maxTotalAlerts);
    }

    return { saved, drift: { ...drift, triggeredAlerts: savedAlerts }, newAlerts: savedAlerts };
  }

  getMriHistory(mint: string, limit = 30): MriSnapshotRecord[] {
    const rows = this.stmtHistory.all(mint, limit) as unknown as SnapshotRow[];
    return rows.map(mapSnapshotRow).reverse();
  }

  listAlerts(options: { mint?: string; limit?: number } = {}): SentinelAnomalyAlert[] {
    const limit = Math.max(1, Math.min(200, options.limit ?? 40));
    const rows = options.mint
      ? (this.stmtAlertsByMint.all(options.mint, limit) as unknown as AlertRow[])
      : (this.stmtAlertsAll.all(limit) as unknown as AlertRow[]);
    return rows.map(mapAlertRow);
  }

  upsertWatchlist(item: {
    mint: string;
    symbol: string;
    name: string;
    imageUrl?: string | null;
    minSurvivalScore?: number;
    maxRtLossPct?: number;
    maxWashScore?: number;
  }): PersistedWatchlistItem {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO watchlist_entries (
          mint, symbol, name, image_url, min_survival_score, max_rt_loss_pct, max_wash_score, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(mint) DO UPDATE SET
          symbol = excluded.symbol, name = excluded.name, image_url = excluded.image_url,
          min_survival_score = excluded.min_survival_score, max_rt_loss_pct = excluded.max_rt_loss_pct,
          max_wash_score = excluded.max_wash_score, updated_at = excluded.updated_at`
      )
      .run(
        item.mint,
        item.symbol,
        item.name,
        item.imageUrl ?? null,
        item.minSurvivalScore ?? 55,
        item.maxRtLossPct ?? 5.0,
        item.maxWashScore ?? 65,
        now,
        now
      );

    const row = this.db
      .prepare('SELECT * FROM watchlist_entries WHERE mint = ?')
      .get(item.mint) as unknown as WatchlistRow;

    return {
      mint: row.mint,
      symbol: row.symbol,
      name: row.name,
      imageUrl: row.image_url,
      minSurvivalScore: row.min_survival_score,
      maxRtLossPct: row.max_rt_loss_pct,
      maxWashScore: row.max_wash_score,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      latestSnapshot: this.getLatestSnapshot(row.mint),
    };
  }

  listWatchlist(): PersistedWatchlistItem[] {
    const rows = this.db
      .prepare('SELECT * FROM watchlist_entries ORDER BY updated_at DESC')
      .all() as unknown as WatchlistRow[];

    return rows.map((row) => ({
      mint: row.mint,
      symbol: row.symbol,
      name: row.name,
      imageUrl: row.image_url,
      minSurvivalScore: row.min_survival_score,
      maxRtLossPct: row.max_rt_loss_pct,
      maxWashScore: row.max_wash_score,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      latestSnapshot: this.getLatestSnapshot(row.mint),
    }));
  }

  removeWatchlist(mint: string): boolean {
    const res = this.db.prepare('DELETE FROM watchlist_entries WHERE mint = ?').run(mint);
    return Number(res.changes) > 0;
  }

  saveRadarSnapshot(tab: 'trending' | 'new' | 'liquid', response: RadarResponse): void {
    this.stmtSaveRadar.run(
      tab,
      JSON.stringify(response),
      response.generatedAt || new Date().toISOString()
    );
  }

  getLatestRadarSnapshot(tab: 'trending' | 'new' | 'liquid'): {
    response: RadarResponse;
    fetchedAt: string;
  } | null {
    const row = this.stmtGetRadar.get(tab) as { payload_json: string; fetched_at: string } | undefined;
    if (!row) return null;
    try {
      return { response: JSON.parse(row.payload_json) as RadarResponse, fetchedAt: row.fetched_at };
    } catch {
      return null;
    }
  }

  saveCachedMriReport(mint: string, report: TokenMriReport): void {
    this.stmtSaveMriCache.run(
      mint,
      JSON.stringify(report),
      report.generatedAt || new Date().toISOString()
    );
  }

  getCachedMriReport(mint: string): { report: TokenMriReport; fetchedAt: string } | null {
    const row = this.stmtGetMriCache.get(mint) as
      | { report_json: string; fetched_at: string }
      | undefined;
    if (!row) return null;
    try {
      return { report: JSON.parse(row.report_json) as TokenMriReport, fetchedAt: row.fetched_at };
    } catch {
      return null;
    }
  }

  searchHistoryFts(rawQuery: string, limit = 25): FtsSearchHit[] {
    return queryHistoryFts(this.db, rawQuery, limit);
  }

  pruneOldSnapshots(opts?: {
    maxAgeDays?: number;
    maxTotalAlerts?: number;
  }): { deletedSnapshots: number; deletedAlerts: number } {
    return runRetentionPrune(
      this.db,
      opts?.maxAgeDays ?? this.retentionDays,
      opts?.maxTotalAlerts ?? this.maxTotalAlerts
    );
  }

  getStats(): {
    schemaVersion: number;
    snapshots: number;
    alerts: number;
    watchlist: number;
    ftsRows: number;
  } {
    const s = this.db.prepare('SELECT COUNT(*) AS c FROM mri_snapshots').get() as { c: number };
    const a = this.db.prepare('SELECT COUNT(*) AS c FROM anomaly_alerts').get() as { c: number };
    const w = this.db.prepare('SELECT COUNT(*) AS c FROM watchlist_entries').get() as { c: number };
    const f = this.db.prepare('SELECT COUNT(*) AS c FROM sonde_history_fts').get() as { c: number };
    return {
      schemaVersion: this.schemaVersion,
      snapshots: s.c,
      alerts: a.c,
      watchlist: w.c,
      ftsRows: f.c,
    };
  }

  checkpointAndClose(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
    }
    try {
      if (this.dbPath !== ':memory:') {
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      }
    } catch {
      // ignore checkpoint failure on shutdown
    } finally {
      this.db.close();
    }
  }

  close(): void {
    this.checkpointAndClose();
  }
}
