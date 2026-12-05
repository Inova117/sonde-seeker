import { useEffect, useState } from 'react';
import { RefreshCw, Trash2, Wallet } from 'lucide-react';
import { api, type HealthResponse } from '../lib/api.js';
import { formatTimeAgo, formatUsdPrice, shortAddress } from '../lib/format.js';
import type { ConnectedWallet } from '../lib/mwa.js';
import {
  isNativeSeekerEnv,
  sendSeekerAlert,
  triggerHaptic,
  type SentinelThresholds,
  type WatchlistEntry,
} from '../lib/seeker.js';
import { useSentinelStream } from '../hooks/useSentinelStream.js';
import { AttributionBadge } from '../components/AttributionBadge.js';
import { MainnetCalibrationCard } from '../components/MainnetCalibrationCard.js';
import { SentinelAlertsCard } from '../components/SentinelAlertsCard.js';
import { SentinelGuardrailsCard } from '../components/SentinelGuardrailsCard.js';

interface SentinelViewProps {
  watchlist: WatchlistEntry[];
  thresholds: SentinelThresholds;
  wallet: ConnectedWallet | null;
  onWalletConnected: (wallet: ConnectedWallet) => void;
  onThresholdsChange: (next: SentinelThresholds) => void;
  onRemoveWatch: (mint: string) => void;
  onUpdateWatchEntry: (entry: WatchlistEntry) => void;
  onSelectMint: (mint: string) => void;
}

export function SentinelView({
  watchlist,
  thresholds,
  wallet,
  onWalletConnected,
  onThresholdsChange,
  onRemoveWatch,
  onUpdateWatchEntry,
  onSelectMint,
}: SentinelViewProps) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [scanningAll, setScanningAll] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const { alerts, connected: sseConnected, refreshAlerts } = useSentinelStream(
    thresholds.notificationsEnabled
  );

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => {});
  }, []);

  const handleRescanAll = async () => {
    if (watchlist.length === 0) return;
    setScanningAll(true);
    setStatusMessage(null);
    let alertCount = 0;

    for (const item of watchlist) {
      try {
        const report = await api.getTokenMri(item.mint, '15m');
        const rtLoss = report.roundTrip.referenceLoss1SolPct;
        onUpdateWatchEntry({
          ...item,
          symbol: report.token.symbol,
          name: report.token.name,
          imageUrl: report.token.imageUrl,
          lastSurvivalScore: report.survival.score,
          lastRoundTripLossPct: rtLoss,
          lastWashScore: report.washIndex.washScore,
          lastPriceUsd: report.token.priceUsd,
          lastScannedAt: report.generatedAt,
        });

        const breached =
          report.survival.score < thresholds.minSurvivalScore ||
          (rtLoss !== null && rtLoss > thresholds.maxRoundTripLossPct) ||
          report.washIndex.washScore > thresholds.maxWashScore;

        if (breached && thresholds.notificationsEnabled) {
          alertCount += 1;
          await sendSeekerAlert(
            `SONDE Sentinel · ${report.token.symbol}`,
            `Score ${report.survival.score}/100 | 1 SOL RT: ${rtLoss !== null ? `-${rtLoss.toFixed(1)}%` : 'Blocked'}`
          );
        }
      } catch {
        // continue scanning remaining mints
      }
    }

    api.getHealth().then(setHealth).catch(() => {});
    refreshAlerts();
    await triggerHaptic(alertCount > 0 ? 'warning' : 'success');
    setStatusMessage(
      alertCount > 0
        ? `Sweep complete: ${alertCount} token(s) breached alert guardrails.`
        : `Sweep complete: ${watchlist.length} guarded token(s) persisted to SQLite.`
    );
    setScanningAll(false);
  };

  const handleConnect = async () => {
    setStatusMessage(null);
    try {
      const { connectSolanaWallet } = await import('../lib/mwa.js');
      const w = await connectSolanaWallet();
      onWalletConnected(w);
      await triggerHaptic('success');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to connect wallet');
    }
  };

  const handleTestAlert = async () => {
    await triggerHaptic('warning');
    const ok = await sendSeekerAlert(
      'SONDE Sentinel Armed',
      'Real-time CoinGecko Onchain, SQLite Drift & Jupiter exit-cliff guardrails are active.'
    );
    setStatusMessage(
      ok
        ? 'Local notification delivered.'
        : 'Haptic fired. Grant OS notification permission on Seeker to receive alerts.'
    );
  };

  return (
    <div className="space-y-4 px-4 pt-4 pb-36 safe-top">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[20px] font-semibold tracking-tight text-[#FAFAFA]">Sentinel</h1>
            <output
              aria-live="polite"
              className="inline-flex items-center gap-1 font-mono-num text-[10px] font-medium text-[#8E8E93]"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  sseConnected ? 'bg-[#00D084]' : 'bg-[#98989F]'
                }`}
              />
              {sseConnected ? 'Live' : 'Reconnecting'}
            </output>
          </div>
          <p className="mt-0.5 text-[12px] text-[#8E8E93]">Watchlist drift &amp; MWA telemetry</p>
        </div>
        <AttributionBadge tier={health?.coingeckoTier} compact />
      </div>

      {/* MWA Wallet Row */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#161619]">
            <Wallet className="h-4 w-4 text-[#00D084]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-[#FAFAFA]">
              {wallet ? wallet.label : 'Mobile Wallet Adapter 2.0'}
            </div>
            <div className="font-mono-num text-[11px] text-[#8E8E93]">
              {wallet ? shortAddress(wallet.publicKey, 8, 8) : 'Connect Seed Vault or wallet'}
            </div>
          </div>
        </div>
        {!wallet && (
          <button
            type="button"
            onClick={handleConnect}
            className="shrink-0 rounded-full bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-semibold text-black"
          >
            Connect
          </button>
        )}
      </div>

      <SentinelAlertsCard alerts={alerts} onSelectMint={onSelectMint} />

      {/* Guarded Watchlist */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10]">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
            Guarded Watchlist ({watchlist.length})
          </span>
          <button
            type="button"
            disabled={scanningAll || watchlist.length === 0}
            onClick={handleRescanAll}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#161619] px-3 py-1 text-[11px] font-medium text-[#FAFAFA] hover:bg-white/[0.14] disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3 w-3 ${scanningAll ? 'animate-spin text-[#00D084]' : ''}`}
              strokeWidth={1.75}
            />
            Sweep
          </button>
        </div>

        {statusMessage && (
          <output
            aria-live="polite"
            className="block border-b border-white/[0.06] bg-[#161619] px-4 py-2 text-[11px] text-[#00D084]"
          >
            {statusMessage}
          </output>
        )}

        {watchlist.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-[#98989F]">
            Open any token from Radar and tap <strong className="text-[#FAFAFA]">Guard</strong> to monitor exit depth and drift here.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {watchlist.map((item) => (
              <div key={item.mint} className="flex items-center justify-between gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => onSelectMint(item.mint)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="text-[14px] font-semibold text-[#FAFAFA]">{item.symbol}</span>
                    {item.lastSurvivalScore !== null && (
                      <span className="font-mono-num text-[11px] text-[#8E8E93]">
                        MRI {item.lastSurvivalScore}
                      </span>
                    )}
                    {item.lastRoundTripLossPct !== null && (
                      <span className="font-mono-num text-[11px] text-[#98989F]">
                        RT -{item.lastRoundTripLossPct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono-num text-[10px] text-[#98989F]">
                    {formatUsdPrice(item.lastPriceUsd)} ·{' '}
                    {item.lastScannedAt ? formatTimeAgo(item.lastScannedAt) : 'Pending'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveWatch(item.mint)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#98989F] hover:bg-white/[0.08] hover:text-[#FF453A]"
                  aria-label={`Remove ${item.symbol}`}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <SentinelGuardrailsCard
        thresholds={thresholds}
        onThresholdsChange={onThresholdsChange}
        onTestHaptic={() => void triggerHaptic('heavy')}
        onTestAlert={() => void handleTestAlert()}
      />

      <MainnetCalibrationCard />

      {/* Infrastructure Provenance */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
          System Provenance
        </div>
        <div className="mt-3 space-y-2 font-mono-num text-[11px]">
          <div className="flex justify-between">
            <span className="text-[#8E8E93]">Target</span>
            <span className="text-[#FAFAFA]">
              {isNativeSeekerEnv() ? 'Seeker Android (Capacitor)' : 'Mobile Web / PWA'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8E8E93]">Solana Slot</span>
            <span className="text-[#FAFAFA]">
              {health?.solanaSlot ? `#${health.solanaSlot.toLocaleString('en-US')}` : 'Live'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8E8E93]">SQLite WAL</span>
            <span className="text-[#FAFAFA]">
              {health?.persistence
                ? `${health.persistence.snapshots} snaps · ${health.persistence.alerts} alerts`
                : 'Ready'}
            </span>
          </div>
        </div>
        <div className="mt-3.5 flex justify-center border-t border-white/[0.06] pt-2.5">
          <AttributionBadge tier={health?.coingeckoTier} />
        </div>
      </div>
    </div>
  );
}
