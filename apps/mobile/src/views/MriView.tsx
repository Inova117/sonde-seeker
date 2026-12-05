import { lazy, Suspense, useState } from 'react';
import type { PoolSummary, TokenMriReport } from '@sonde/core';
import {
  ArrowLeft,
  ArrowLeftRight,
  Bookmark,
  BookmarkCheck,
  Copy,
  FileBadge,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { formatCompactUsd, formatSignedPct, formatUsdPrice, shortAddress } from '../lib/format.js';
import type { ConnectedWallet } from '../lib/mwa.js';
import { triggerHaptic } from '../lib/seeker.js';
import { useMriReport } from '../hooks/useMriReport.js';
import { AttributionBadge } from '../components/AttributionBadge.js';
import { TokenAvatar } from '../components/TokenAvatar.js';
import { MriHeaderCard } from '../components/MriHeaderCard.js';
import { OnChainPreflightCard } from '../components/OnChainPreflightCard.js';
import { ForensicFindingsCard } from '../components/ForensicFindingsCard.js';
import { DriftHistoryCard } from '../components/DriftHistoryCard.js';
import { RoundTripCurve } from '../components/RoundTripCurve.js';
import { CandlestickChart } from '../components/CandlestickChart.js';
import { MicrostructureBreakdown } from '../components/MicrostructureBreakdown.js';
import { TradeTapeCard } from '../components/TradeTapeCard.js';

const SafeSwapSheet = lazy(() =>
  import('../components/SafeSwapSheet.js').then((m) => ({ default: m.SafeSwapSheet }))
);
const MriProofCardModal = lazy(() =>
  import('../components/MriProofCardModal.js').then((m) => ({ default: m.MriProofCardModal }))
);
const CompareSheet = lazy(() =>
  import('../components/CompareSheet.js').then((m) => ({ default: m.CompareSheet }))
);

interface MriViewProps {
  mint: string;
  initialPool?: PoolSummary | null;
  isWatched: boolean;
  wallet: ConnectedWallet | null;
  onWalletConnected: (wallet: ConnectedWallet) => void;
  onBack: () => void;
  onToggleWatch: (report: TokenMriReport) => void;
  onReportLoaded?: (report: TokenMriReport) => void;
}

export function MriView({
  mint,
  initialPool,
  isWatched,
  wallet,
  onWalletConnected,
  onBack,
  onToggleWatch,
  onReportLoaded,
}: MriViewProps) {
  const [timeframe, setTimeframe] = useState<'5m' | '15m' | '1h'>('15m');
  const [copied, setCopied] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);

  const { report, history, loading, refreshing, error, reload } = useMriReport(
    mint,
    timeframe,
    onReportLoaded
  );

  const handleCopyMint = async () => {
    try {
      await navigator.clipboard.writeText(mint);
      setCopied(true);
      void triggerHaptic('light');
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-black pb-28">
      {/* Minimal translucent nav bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/[0.07] bg-black/85 px-3 py-2.5 backdrop-blur-xl safe-top">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-9 items-center gap-1 rounded-full bg-[#161619] px-3 text-xs font-medium text-[#FAFAFA] hover:bg-white/[0.14]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          Back
        </button>

        <div className="min-w-0 text-center">
          <div className="truncate text-[13px] font-semibold text-[#FAFAFA]">
            {report
              ? `${report.token.symbol} MRI`
              : initialPool
                ? `${initialPool.baseSymbol} MRI`
                : 'Running MRI…'}
          </div>
          <button
            type="button"
            onClick={handleCopyMint}
            className="inline-flex items-center gap-1 font-mono-num text-[10px] text-[#8E8E93] hover:text-[#FAFAFA]"
          >
            {shortAddress(mint, 5, 5)}
            <Copy className="h-2.5 w-2.5" strokeWidth={1.75} />
            {copied && <span className="text-[#00D084]">Copied</span>}
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            disabled={!report}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#161619] text-[#8E8E93] hover:text-[#FAFAFA] disabled:opacity-40"
            aria-label="Compare side by side"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setProofOpen(true)}
            disabled={!report}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#161619] text-[#00D084] hover:bg-white/[0.14] disabled:opacity-40"
            aria-label="Open MRI Proof Card"
          >
            <FileBadge className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => void reload(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#161619] text-[#8E8E93] hover:text-[#FAFAFA]"
            aria-label="Rescan MRI"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#00D084]' : ''}`}
              strokeWidth={1.75}
            />
          </button>
        </div>
      </header>

      {loading && !report && (
        <div className="space-y-3.5 px-4 pt-4">
          {initialPool ? (
            <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <TokenAvatar
                    symbol={initialPool.baseSymbol}
                    imageUrl={initialPool.baseImageUrl}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <h2 className="truncate text-[18px] font-bold tracking-tight text-[#FAFAFA]">
                        {initialPool.baseSymbol}
                      </h2>
                      <span className="font-mono-num text-[11px] font-medium uppercase text-[#00D084]">
                        Scanning
                      </span>
                    </div>
                    <div className="truncate text-[12px] text-[#8E8E93]">{initialPool.baseName}</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="font-mono-num text-[19px] font-bold tracking-tight text-[#FAFAFA]">
                        {formatUsdPrice(initialPool.priceUsd)}
                      </span>
                      {initialPool.priceChange24hPct !== null && (
                        <span
                          className={`font-mono-num text-xs font-medium ${
                            initialPool.priceChange24hPct >= 0
                              ? 'text-[#00D084]'
                              : 'text-[#FF453A]'
                          }`}
                        >
                          {formatSignedPct(initialPool.priceChange24hPct)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-full border-4 border-white/[0.08]">
                  <RefreshCw className="h-4 w-4 animate-spin text-[#00D084]" strokeWidth={2} />
                  <span className="mt-0.5 text-[8px] font-medium uppercase tracking-widest text-[#98989F]">
                    MRI
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3.5 font-mono-num text-[11px]">
                <div className="rounded-xl bg-[#161619] px-3 py-2">
                  <div className="text-[10px] text-[#98989F]">DEX Pool</div>
                  <div className="mt-0.5 truncate font-semibold text-[#FAFAFA]">
                    {initialPool.dexName}
                  </div>
                </div>
                <div className="rounded-xl bg-[#161619] px-3 py-2">
                  <div className="text-[10px] text-[#98989F]">Liquidity</div>
                  <div className="mt-0.5 font-semibold text-[#FAFAFA]">
                    {formatCompactUsd(initialPool.reserveUsd)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#161619] px-3 py-2">
                  <div className="text-[10px] text-[#98989F]">24h Volume</div>
                  <div className="mt-0.5 font-semibold text-[#FAFAFA]">
                    {formatCompactUsd(initialPool.volume24hUsd)}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                <AttributionBadge />
                <span className="font-mono-num text-[10px] text-[#98989F]">
                  L1 Live · Running L2 &amp; L3…
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/[0.07] bg-[#0E0E10] px-6 py-12 text-center">
              <RefreshCw className="h-6 w-6 animate-spin text-[#00D084]" strokeWidth={1.75} />
              <div>
                <div className="text-sm font-semibold text-[#FAFAFA]">Running 3-Layer MRI</div>
                <p className="mt-1 max-w-[280px] text-xs text-[#98989F]">
                  Analyzing CoinGecko trade tape, Solana Mainnet Token-2022 custody &amp; Jupiter dual-leg exit depth…
                </p>
              </div>
              <AttributionBadge compact className="mt-1" />
            </div>
          )}

          {/* Crisp progressive OLED skeletons for L2 Token-2022 & L3 Jupiter Exit Curve */}
          <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#98989F]">
                L2 · Token-2022 Custody &amp; Holder Forensics
              </span>
              <span className="font-mono-num text-[10px] text-[#00D084]">Solana RPC…</span>
            </div>
            <div className="mt-3 space-y-2.5">
              <div className="h-3.5 w-3/4 rounded bg-[#161619] animate-pulse-subtle" />
              <div className="h-3 w-1/2 rounded bg-[#161619] animate-pulse-subtle" />
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#98989F]">
                L3 · Jupiter Dual-Leg Exit Depth Curve
              </span>
              <span className="font-mono-num text-[10px] text-[#00D084]">Simulating SOL…</span>
            </div>
            <div className="mt-3 h-28 w-full rounded-xl bg-[#161619] animate-pulse-subtle" />
          </div>
        </div>
      )}

      {error && !report && (
        <div className="m-4 rounded-2xl border border-white/[0.08] bg-[#0E0E10] p-4 text-xs">
          <div className="font-semibold text-[#FF453A]">Token MRI Failed</div>
          <p className="mt-1 text-[11px] text-[#8E8E93]">{error}</p>
          <button
            type="button"
            onClick={() => void reload(false)}
            className="mt-3 rounded-full bg-[#FAFAFA] px-4 py-1.5 text-xs font-semibold text-black"
          >
            Retry Scan
          </button>
        </div>
      )}

      {report && (
        <div className="space-y-3.5 px-4 pt-4">
          <MriHeaderCard report={report} onOpenProofCard={() => setProofOpen(true)} />
          <OnChainPreflightCard preflight={report.onChainPreflight} forensics={report.forensics} />
          <ForensicFindingsCard flags={report.survival.flags} />
          <DriftHistoryCard history={history} />
          <RoundTripCurve analysis={report.roundTrip} />
          <CandlestickChart
            candles={report.ohlcv.candles}
            timeframe={timeframe}
            onTimeframeChange={setTimeframe}
            parkinsonVolatilityPct={report.liquidity.parkinsonVolatilityPct}
            loading={refreshing}
          />
          <MicrostructureBreakdown report={report} />
          <TradeTapeCard trades={report.recentTrades} dexName={report.primaryPool?.dexName} />
        </div>
      )}

      {report && (
        <div className="fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-[460px] border-t border-white/10 bg-black/85 px-4 pt-2.5 pb-3 backdrop-blur-xl safe-bottom">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                void triggerHaptic('light');
                onToggleWatch(report);
              }}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-colors ${
                isWatched
                  ? 'bg-[#161619] text-[#00D084] ring-1 ring-[#00D084]/40'
                  : 'bg-[#161619] text-[#FAFAFA] hover:bg-white/[0.14]'
              }`}
            >
              {isWatched ? (
                <BookmarkCheck className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Bookmark className="h-4 w-4" strokeWidth={1.75} />
              )}
              {isWatched ? 'Guarded' : 'Guard'}
            </button>

            <button
              type="button"
              onClick={() => {
                void triggerHaptic('medium');
                setSwapOpen(true);
              }}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#00D084] text-[13px] font-semibold text-black transition-transform active:scale-[0.98] hover:brightness-110"
            >
              <Zap className="h-4 w-4" strokeWidth={2} />
              Simulate &amp; Safe-Exit Swap
            </button>
          </div>
        </div>
      )}

      {report && (
        <Suspense fallback={null}>
          {swapOpen && (
            <SafeSwapSheet
              open={swapOpen}
              report={report}
              wallet={wallet}
              onWalletConnected={onWalletConnected}
              onClose={() => setSwapOpen(false)}
            />
          )}
          {proofOpen && (
            <MriProofCardModal open={proofOpen} report={report} onClose={() => setProofOpen(false)} />
          )}
          {compareOpen && (
            <CompareSheet open={compareOpen} baseReport={report} onClose={() => setCompareOpen(false)} />
          )}
        </Suspense>
      )}
    </div>
  );
}
