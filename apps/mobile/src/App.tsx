import { lazy, Suspense, useEffect, useState } from 'react';
import type { PoolSummary, TokenMriReport } from '@sonde/core';
import { Briefcase, QrCode, Radar, Shield } from 'lucide-react';
import { api } from './lib/api.js';
import type { ConnectedWallet } from './lib/mwa.js';
import {
  initSeekerStatusBar,
  loadThresholds,
  loadWatchlist,
  saveThresholds,
  saveWatchlist,
  triggerHaptic,
  type SentinelThresholds,
  type WatchlistEntry,
} from './lib/seeker.js';
import { RadarView } from './views/RadarView.js';

const WalletView = lazy(() =>
  import('./views/WalletView.js').then((m) => ({ default: m.WalletView }))
);
const MriView = lazy(() =>
  import('./views/MriView.js').then((m) => ({ default: m.MriView }))
);
const SentinelView = lazy(() =>
  import('./views/SentinelView.js').then((m) => ({ default: m.SentinelView }))
);
const QrScannerSheet = lazy(() =>
  import('./components/QrScannerSheet.js').then((m) => ({ default: m.QrScannerSheet }))
);

function ViewFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-black text-xs text-[#8E8E93]">
      Loading…
    </div>
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<'radar' | 'wallet' | 'sentinel'>('radar');
  const [selectedMint, setSelectedMint] = useState<string | null>(null);
  const [selectedInitialPool, setSelectedInitialPool] = useState<PoolSummary | null>(null);
  const [pendingWalletAddress, setPendingWalletAddress] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const openMintMri = (mint: string, initialPool?: PoolSummary) => {
    setSelectedInitialPool(initialPool ?? null);
    setSelectedMint(mint);
  };

  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() => loadWatchlist());
  const [thresholds, setThresholds] = useState<SentinelThresholds>(() => loadThresholds());

  useEffect(() => {
    void initSeekerStatusBar();
  }, []);

  const updateWatchlist = (next: WatchlistEntry[]) => {
    setWatchlist(next);
    saveWatchlist(next);
  };

  const handleToggleWatch = (report: TokenMriReport) => {
    const exists = watchlist.some((w) => w.mint === report.mint);
    if (exists) {
      updateWatchlist(watchlist.filter((w) => w.mint !== report.mint));
      void api.deleteWatchlist(report.mint).catch(() => {});
      return;
    }
    const entry: WatchlistEntry = {
      mint: report.mint,
      symbol: report.token.symbol,
      name: report.token.name,
      imageUrl: report.token.imageUrl,
      addedAt: new Date().toISOString(),
      lastSurvivalScore: report.survival.score,
      lastRoundTripLossPct: report.roundTrip.referenceLoss1SolPct,
      lastWashScore: report.washIndex.washScore,
      lastPriceUsd: report.token.priceUsd,
      lastScannedAt: report.generatedAt,
    };
    updateWatchlist([entry, ...watchlist]);
    void api
      .upsertWatchlist({
        mint: report.mint,
        symbol: report.token.symbol,
        name: report.token.name,
        imageUrl: report.token.imageUrl,
        minSurvivalScore: thresholds.minSurvivalScore,
        maxRtLossPct: thresholds.maxRoundTripLossPct,
        maxWashScore: thresholds.maxWashScore,
      })
      .catch(() => {});
  };

  const handleRemoveWatch = (mint: string) => {
    updateWatchlist(watchlist.filter((w) => w.mint !== mint));
    void api.deleteWatchlist(mint).catch(() => {});
  };

  const handleReportLoaded = (report: TokenMriReport) => {
    if (!watchlist.some((w) => w.mint === report.mint)) return;
    updateWatchlist(
      watchlist.map((w) =>
        w.mint === report.mint
          ? {
              ...w,
              symbol: report.token.symbol,
              name: report.token.name,
              imageUrl: report.token.imageUrl,
              lastSurvivalScore: report.survival.score,
              lastRoundTripLossPct: report.roundTrip.referenceLoss1SolPct,
              lastWashScore: report.washIndex.washScore,
              lastPriceUsd: report.token.priceUsd,
              lastScannedAt: report.generatedAt,
            }
          : w
      )
    );
  };

  const handleThresholdsChange = (next: SentinelThresholds) => {
    setThresholds(next);
    saveThresholds(next);
  };

  return (
    <div className="min-h-screen bg-black text-[#FAFAFA]">
      <div className="relative mx-auto min-h-screen w-full max-w-[460px] bg-black sm:border-x sm:border-white/[0.08]">
        {selectedMint ? (
          <Suspense fallback={<ViewFallback />}>
            <MriView
              mint={selectedMint}
              initialPool={selectedInitialPool}
              isWatched={watchlist.some((w) => w.mint === selectedMint)}
              wallet={wallet}
              onWalletConnected={setWallet}
              onBack={() => {
                setSelectedMint(null);
                setSelectedInitialPool(null);
              }}
              onToggleWatch={handleToggleWatch}
              onReportLoaded={handleReportLoaded}
            />
          </Suspense>
        ) : activeTab === 'radar' ? (
          <RadarView
            wallet={wallet}
            onSelectMint={openMintMri}
            onOpenScanner={() => setScannerOpen(true)}
            onLaunchWalletMri={(addr) => {
              setPendingWalletAddress(addr ?? null);
              setActiveTab('wallet');
            }}
          />
        ) : activeTab === 'wallet' ? (
          <Suspense fallback={<ViewFallback />}>
            <WalletView
              wallet={wallet}
              initialAddress={pendingWalletAddress}
              onWalletConnected={setWallet}
              onSelectMint={(mint) => openMintMri(mint)}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<ViewFallback />}>
            <SentinelView
              watchlist={watchlist}
              thresholds={thresholds}
              wallet={wallet}
              onWalletConnected={setWallet}
              onThresholdsChange={handleThresholdsChange}
              onRemoveWatch={handleRemoveWatch}
              onUpdateWatchEntry={(entry) =>
                updateWatchlist(watchlist.map((w) => (w.mint === entry.mint ? entry : w)))
              }
              onSelectMint={(mint) => openMintMri(mint)}
            />
          </Suspense>
        )}

        {/* Native frosted-glass OLED bottom navigation bar (44px+ touch targets, single active indicator) */}
        {!selectedMint && (
          <nav
            aria-label="Primary navigation"
            className="fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-[460px] border-t border-white/10 bg-black/90 px-2 pt-1.5 pb-2 backdrop-blur-xl safe-bottom"
          >
            <div className="grid grid-cols-4 items-center">
              <button
                type="button"
                aria-current={!scannerOpen && activeTab === 'radar' ? 'page' : undefined}
                onClick={() => {
                  setScannerOpen(false);
                  setActiveTab('radar');
                  void triggerHaptic('light');
                }}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-colors ${
                  !scannerOpen && activeTab === 'radar'
                    ? 'text-[#FAFAFA]'
                    : 'text-[#98989F] hover:text-[#FAFAFA]'
                }`}
              >
                <Radar className="h-[20px] w-[20px]" strokeWidth={1.75} />
                <span>Radar</span>
              </button>

              <button
                type="button"
                aria-current={!scannerOpen && activeTab === 'wallet' ? 'page' : undefined}
                onClick={() => {
                  setScannerOpen(false);
                  setActiveTab('wallet');
                  void triggerHaptic('light');
                }}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-colors ${
                  !scannerOpen && activeTab === 'wallet'
                    ? 'text-[#FAFAFA]'
                    : 'text-[#98989F] hover:text-[#FAFAFA]'
                }`}
              >
                <Briefcase className="h-[20px] w-[20px]" strokeWidth={1.75} />
                <span>Wallet</span>
              </button>

              <button
                type="button"
                aria-expanded={scannerOpen}
                onClick={() => {
                  void triggerHaptic('medium');
                  setScannerOpen(true);
                }}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-colors active:opacity-70 ${
                  scannerOpen ? 'text-[#00D084]' : 'text-[#98989F] hover:text-[#FAFAFA]'
                }`}
                aria-label="Scan QR or Solana Mint"
              >
                <QrCode className="h-[20px] w-[20px]" strokeWidth={1.75} />
                <span>Scan</span>
              </button>

              <button
                type="button"
                aria-current={!scannerOpen && activeTab === 'sentinel' ? 'page' : undefined}
                onClick={() => {
                  setScannerOpen(false);
                  setActiveTab('sentinel');
                  void triggerHaptic('light');
                }}
                className={`relative flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition-colors ${
                  !scannerOpen && activeTab === 'sentinel'
                    ? 'text-[#FAFAFA]'
                    : 'text-[#98989F] hover:text-[#FAFAFA]'
                }`}
              >
                <Shield className="h-[20px] w-[20px]" strokeWidth={1.75} />
                <span>Sentinel</span>
                {watchlist.length > 0 && (
                  <span className="absolute top-1.5 right-6 h-1.5 w-1.5 rounded-full bg-[#00D084]" />
                )}
              </button>
            </div>
          </nav>
        )}

        {scannerOpen && (
          <Suspense fallback={null}>
            <QrScannerSheet
              open={scannerOpen}
              onClose={() => setScannerOpen(false)}
              onDetectedMint={(mint) => openMintMri(mint)}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}

export default App;
