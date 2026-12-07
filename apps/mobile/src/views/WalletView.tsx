import { useCallback, useEffect, useState } from 'react';
import type { WalletPortfolioMriReport } from '@sonde/core';
import { ChevronRight, Loader2, Search, Wallet } from 'lucide-react';
import { api } from '../lib/api.js';
import { formatCompactUsd, formatUsdPrice, shortAddress } from '../lib/format.js';
import type { ConnectedWallet } from '../lib/mwa.js';
import { extractSolanaMintFromInput } from '../lib/solanaAddress.js';
import { triggerHaptic } from '../lib/seeker.js';
import { AttributionBadge } from '../components/AttributionBadge.js';

interface WalletViewProps {
  wallet: ConnectedWallet | null;
  initialAddress?: string | null;
  onWalletConnected: (wallet: ConnectedWallet) => void;
  onSelectMint: (mint: string) => void;
}

const SAMPLE_MAINNET_WALLETS = [
  { label: 'Toly.sol', address: '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY' },
  { label: 'Solana Foundation', address: '7VHUFJHWu2CuExkJcJrzhQPJ2oygupTWkL2A2For4BmE' },
];

const RISK_META = {
  clean: { label: 'CLEAN', className: 'text-[#00D084]' },
  caution: { label: 'CAUTION', className: 'text-[#F59E0B]' },
  hazard: { label: 'HAZARD', className: 'text-[#F59E0B]' },
  illiquid: { label: 'NO EXIT', className: 'text-[#F59E0B]' },
  toxic: { label: 'TOXIC', className: 'text-[#FF453A]' },
} as const;

export function WalletView({
  wallet,
  initialAddress,
  onWalletConnected,
  onSelectMint,
}: WalletViewProps) {
  const [addressInput, setAddressInput] = useState(initialAddress ?? wallet?.publicKey ?? '');
  const [report, setReport] = useState<WalletPortfolioMriReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scanAddress = useCallback(async (rawAddr: string) => {
    const clean = extractSolanaMintFromInput(rawAddr);
    if (!clean) {
      setError('Enter a valid Solana Base58 wallet address.');
      return;
    }
    setAddressInput(clean);
    setLoading(true);
    setError(null);
    void triggerHaptic('light');
    try {
      const data = await api.getWalletMri(clean);
      setReport(data);
      if (data.toxicPositionsCount > 0 || data.portfolioHaircutPct >= 15) {
        void triggerHaptic('warning');
      } else {
        void triggerHaptic('success');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Wallet Portfolio MRI');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialAddress) {
      void scanAddress(initialAddress);
    }
  }, [initialAddress, scanAddress]);

  const handleConnectAndScan = async () => {
    setError(null);
    try {
      const { connectSolanaWallet } = await import('../lib/mwa.js');
      const connected = await connectSolanaWallet();
      onWalletConnected(connected);
      await scanAddress(connected.publicKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MWA wallet connection failed');
    }
  };

  return (
    <div className="space-y-4 px-4 pt-4 pb-24 safe-top">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-[#FAFAFA]">Wallet MRI</h1>
          <p className="mt-0.5 text-[12px] text-[#8E8E93]">Paper vs Real Liquid Exit Value</p>
        </div>
        <AttributionBadge tier={report?.dataTier} compact />
      </div>

      {/* Clean input surface */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-3.5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#98989F]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void scanAddress(addressInput);
              }}
              placeholder="Paste any Solana wallet address…"
              className="w-full rounded-xl bg-[#161619] py-2.5 pr-3 pl-8 font-mono-num text-xs text-[#FAFAFA] placeholder:text-[#98989F] focus:outline-none focus:ring-1 focus:ring-white/20"
            />
          </div>
          <button
            type="button"
            disabled={loading || !addressInput.trim()}
            onClick={() => void scanAddress(addressInput)}
            className="rounded-xl bg-[#FAFAFA] px-4 text-xs font-semibold text-black transition-transform active:scale-95 disabled:opacity-40"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Scan'}
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              wallet ? void scanAddress(wallet.publicKey) : void handleConnectAndScan()
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-[#161619] px-3 py-1.5 text-[11px] font-medium text-[#FAFAFA] hover:bg-white/[0.12]"
          >
            <Wallet className="h-3 w-3 text-[#00D084]" strokeWidth={1.75} />
            {wallet ? shortAddress(wallet.publicKey, 4, 4) : 'Connect MWA'}
          </button>

          {SAMPLE_MAINNET_WALLETS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => void scanAddress(sample.address)}
              className="rounded-full bg-[#161619] px-3 py-1.5 text-[11px] text-[#8E8E93] hover:text-[#FAFAFA]"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E10] p-3.5 text-xs text-[#FF453A]">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-white/[0.07] bg-[#0E0E10] py-12 text-center">
          <Loader2 className="h-5 w-5 animate-spin text-[#00D084]" />
          <div className="text-xs font-semibold text-[#FAFAFA]">Simulating Full-Balance Exits</div>
          <p className="max-w-[270px] text-[11px] text-[#8E8E93]">
            Querying SPL &amp; Token-2022 accounts on Solana RPC, CoinGecko pricing &amp; live Jupiter exit quotes…
          </p>
        </div>
      )}

      {report && !loading && (
        <div className="space-y-4">
          {/* Hero Real Liquid Exit Value Card */}
          <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E93]">
                  Real Liquid Exit Value
                </div>
                <div className="mt-1 font-mono-num text-[32px] font-bold leading-none tracking-tight text-[#FAFAFA]">
                  {formatCompactUsd(report.totalRealExitValueUsd)}
                </div>
                <div className="mt-2 flex items-center gap-2.5 font-mono-num text-[12px]">
                  <span className="text-[#8E8E93]">
                    Paper {formatCompactUsd(report.totalPaperValueUsd)}
                  </span>
                  <span
                    className={
                      report.portfolioHaircutPct >= 10
                        ? 'font-semibold text-[#FF453A]'
                        : report.portfolioHaircutPct >= 2
                          ? 'text-[#F59E0B]'
                          : 'text-[#00D084]'
                    }
                  >
                    Haircut -{report.portfolioHaircutPct.toFixed(2)}%
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[#161619] px-3 py-2 text-center">
                <div className="font-mono-num text-[18px] font-bold leading-none text-[#FAFAFA]">
                  {report.portfolioHealthScore}
                </div>
                <div className="mt-1 text-[9px] font-medium uppercase tracking-wider text-[#8E8E93]">
                  Health
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#161619] px-3 py-2.5">
                <div className="text-[10px] text-[#8E8E93]">Native SOL</div>
                <div className="mt-0.5 font-mono-num text-xs font-semibold text-[#FAFAFA]">
                  {report.nativeSolBalance.toFixed(2)} SOL
                </div>
                <div className="font-mono-num text-[10px] text-[#98989F]">
                  {formatCompactUsd(report.nativeSolValueUsd)}
                </div>
              </div>
              <div className="rounded-xl bg-[#161619] px-3 py-2.5">
                <div className="text-[10px] text-[#8E8E93]">Exit Haircut</div>
                <div
                  className={`mt-0.5 font-mono-num text-xs font-semibold ${
                    report.hiddenExitHaircutUsd > 10 ? 'text-[#FF453A]' : 'text-[#00D084]'
                  }`}
                >
                  -{formatCompactUsd(report.hiddenExitHaircutUsd)}
                </div>
                <div className="text-[10px] text-[#98989F]">Slippage / traps</div>
              </div>
              <div className="rounded-xl bg-[#161619] px-3 py-2.5">
                <div className="text-[10px] text-[#8E8E93]">Toxic / Haz</div>
                <div
                  className={`mt-0.5 font-mono-num text-xs font-semibold ${
                    report.toxicPositionsCount > 0
                      ? 'text-[#FF453A]'
                      : report.hazardPositionsCount > 0
                        ? 'text-[#F59E0B]'
                        : 'text-[#00D084]'
                  }`}
                >
                  {report.toxicPositionsCount} / {report.hazardPositionsCount}
                </div>
                <div className="font-mono-num text-[10px] text-[#98989F]">
                  {report.totalSplAccountCount} accts
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
              <AttributionBadge tier={report.dataTier} />
              <span className="font-mono-num text-[10px] text-[#98989F]">
                Slot #{report.solanaSlot?.toLocaleString('en-US') ?? '—'}
              </span>
            </div>
          </div>

          {/* Native grouped token list */}
          <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10]">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                Inspected Positions ({report.positions.length})
              </span>
              <span className="text-[10px] text-[#98989F]">Tap for MRI</span>
            </div>

            {report.positions.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[#98989F]">
                No fungible SPL or Token-2022 balances found. Native SOL is 100% liquid.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {report.positions.map((pos) => (
                  <button
                    key={pos.mint}
                    type="button"
                    onClick={() => onSelectMint(pos.mint)}
                    className="flex min-h-[64px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-white/[0.04] hover:bg-white/[0.025]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="truncate text-[14px] font-semibold text-[#FAFAFA]">
                          {pos.symbol}
                        </span>
                        <span
                          className={`font-mono-num text-[10px] font-semibold uppercase ${RISK_META[pos.riskLevel].className}`}
                        >
                          {RISK_META[pos.riskLevel].label}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono-num text-[11px] text-[#8E8E93]">
                        {pos.tokenStandard === 'token-2022' ? 'Token-2022' : 'SPL'} ·{' '}
                        {pos.uiAmount.toLocaleString('en-US', { maximumFractionDigits: 3 })} ·{' '}
                        {formatUsdPrice(pos.priceUsd)}
                      </div>
                      {pos.riskReasons.length > 0 && (
                        <div
                          className={`mt-0.5 truncate text-[10px] ${
                            pos.riskLevel === 'toxic' ? 'text-[#FF453A]' : 'text-[#F59E0B]'
                          }`}
                        >
                          {pos.riskReasons[0]}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono-num text-[13px] font-semibold text-[#FAFAFA]">
                        {pos.realExitValueUsd !== null
                          ? formatCompactUsd(pos.realExitValueUsd)
                          : 'Unsellable'}
                      </div>
                      <div className="font-mono-num text-[10px] text-[#98989F]">
                        {pos.paperValueUsd !== null
                          ? `Paper ${formatCompactUsd(pos.paperValueUsd)}`
                          : 'Paper Unpriced'}
                        {pos.exitHaircutPct !== null && pos.exitHaircutPct > 0.5 && (
                          <span className="ml-1 text-[#F59E0B]">
                            (-{pos.exitHaircutPct.toFixed(1)}%)
                          </span>
                        )}
                      </div>
                    </div>

                    <ChevronRight className="h-4 w-4 shrink-0 text-[#98989F]" strokeWidth={1.75} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
