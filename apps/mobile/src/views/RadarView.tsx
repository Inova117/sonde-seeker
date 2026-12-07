import { useCallback, useEffect, useState } from 'react';
import type { PoolSummary, RadarItem, RadarResponse } from '@sonde/core';
import { ArrowRight, QrCode, RefreshCw, Search, Wallet, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { formatTimeAgo } from '../lib/format.js';
import type { ConnectedWallet } from '../lib/mwa.js';
import { extractSolanaMintFromInput } from '../lib/solanaAddress.js';
import { triggerHaptic } from '../lib/seeker.js';
import { AttributionBadge } from '../components/AttributionBadge.js';
import { FeaturedProbesStrip } from '../components/FeaturedProbesStrip.js';
import { TokenRow } from '../components/TokenRow.js';

interface RadarViewProps {
  wallet: ConnectedWallet | null;
  onSelectMint: (mint: string, initialPool?: PoolSummary) => void;
  onOpenScanner: () => void;
  onLaunchWalletMri: (address?: string) => void;
}

const DEMO_MAINNET_WALLET = '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY';

export function RadarView({
  wallet,
  onSelectMint,
  onOpenScanner,
  onLaunchWalletMri,
}: RadarViewProps) {
  const [tab, setTab] = useState<'trending' | 'new' | 'liquid'>('trending');
  const [radar, setRadar] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [walletQuickInput, setWalletQuickInput] = useState('');
  const [searchResults, setSearchResults] = useState<RadarItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  const loadRadar = useCallback(async (targetTab: 'trending' | 'new' | 'liquid', isRefresh = false) => {
    if (isRefresh) void triggerHaptic('light');
    setLoading(true);
    setError(null);
    try {
      const data = await api.getRadar(targetTab);
      setRadar(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch Solana radar');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRadar(tab);
  }, [tab, loadRadar]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      setSearching(false);
      return;
    }

    const handle = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.search(trimmed);
        setSearchResults(res.items);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => window.clearTimeout(handle);
  }, [query]);

  const directMintCandidate = extractSolanaMintFromInput(query);
  const activeList = searchResults !== null ? searchResults : (radar?.items ?? []);

  const handleQuickWalletSubmit = () => {
    const extracted = extractSolanaMintFromInput(walletQuickInput);
    if (extracted) {
      void triggerHaptic('medium');
      onLaunchWalletMri(extracted);
    }
  };

  return (
    <div className="flex flex-col pb-24">
      {/* Minimalist OLED sticky header */}
      <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-black/88 px-4 pt-3.5 pb-3 backdrop-blur-xl safe-top">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="SONDE" className="h-7 w-7 rounded-lg" />
            <span className="text-[17px] font-semibold tracking-tight text-[#FAFAFA]">SONDE</span>
          </div>

          <div className="flex items-center gap-2.5">
            {radar?.solPriceUsd && (
              <div className="font-mono-num text-[12px] text-[#8E8E93]">
                SOL <span className="font-semibold text-[#FAFAFA]">${radar.solPriceUsd.toFixed(2)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onOpenScanner}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#161619] text-[#FAFAFA] transition-colors active:scale-95 hover:bg-white/[0.14]"
              aria-label="Scan QR or mint"
            >
              <QrCode className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Clean native search bar */}
        <div className="relative mt-3">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#98989F]"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && directMintCandidate) onSelectMint(directMintCandidate);
            }}
            placeholder="Search token or paste Solana mint…"
            className="w-full rounded-xl bg-[#161619] py-2.5 pr-9 pl-9 text-[13px] text-[#FAFAFA] placeholder:text-[#98989F] focus:outline-none focus:ring-1 focus:ring-white/20"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-[#8E8E93] hover:text-[#FAFAFA]"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>

        {directMintCandidate && (
          <button
            type="button"
            onClick={() => onSelectMint(directMintCandidate)}
            className="mt-2.5 flex w-full items-center justify-between rounded-xl bg-[#161619] px-3.5 py-2.5 text-left text-xs text-[#FAFAFA] hover:bg-white/[0.12]"
          >
            <span className="font-medium">Inspect Mint MRI</span>
            <span className="font-mono-num text-[11px] text-[#00D084]">
              {directMintCandidate.slice(0, 6)}…{directMintCandidate.slice(-5)} →
            </span>
          </button>
        )}
      </header>

      {/* Editorial OLED Hero Card — Wallet Real-Exit Haircut (Zero neon border, Zero pill soup) */}
      {searchResults === null && (
        <section className="px-4 pt-4 pb-2">
          <div className="rounded-2xl border border-white/[0.07] bg-[#111113] p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E93]">
              Wallet Portfolio MRI
            </div>
            <h1 className="mt-1 text-[20px] font-semibold leading-tight tracking-tight text-[#FAFAFA]">
              Real Exit Value
            </h1>
            <p className="mt-1 text-[12px] leading-relaxed text-[#8E8E93]">
              Measure what your Solana wallet actually yields in SOL today after slippage, honeypots &amp; Token-2022 traps.
            </p>

            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic('medium');
                  onLaunchWalletMri(wallet?.publicKey);
                }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#FAFAFA] px-4 text-[12px] font-semibold text-black transition-transform active:scale-[0.98] hover:bg-white"
              >
                <Wallet className="h-3.5 w-3.5" strokeWidth={2} />
                {wallet ? 'Scan My Wallet' : 'Connect Wallet'}
              </button>

              <button
                type="button"
                onClick={() => {
                  void triggerHaptic('light');
                  onLaunchWalletMri(DEMO_MAINNET_WALLET);
                }}
                className="inline-flex h-10 items-center gap-1 text-[12px] font-medium text-[#00D084] transition-opacity hover:opacity-80"
              >
                Try Toly.sol live
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#19191D] px-3 py-2">
              <input
                type="text"
                value={walletQuickInput}
                onChange={(e) => setWalletQuickInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleQuickWalletSubmit();
                }}
                placeholder="Paste any Solana wallet address…"
                className="min-w-0 flex-1 bg-transparent font-mono-num text-[11px] text-[#FAFAFA] placeholder:text-[#98989F] focus:outline-none"
              />
              {walletQuickInput.trim() && (
                <button
                  type="button"
                  onClick={handleQuickWalletSubmit}
                  className="text-[11px] font-semibold text-[#00D084]"
                >
                  Scan
                </button>
              )}
            </div>
          </div>

          {/* 30-Second Judge Comparison: 1-tap Solana Mainnet archetypes */}
          <FeaturedProbesStrip
            onSelectMint={(mint) => onSelectMint(mint)}
            onLaunchWalletMri={(addr) => onLaunchWalletMri(addr)}
          />

          {/* Segmented control + Refresh */}
          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-3 rounded-xl bg-[#111113] p-1">
              {[
                { id: 'trending' as const, label: 'Trending' },
                { id: 'new' as const, label: 'New Pools' },
                { id: 'liquid' as const, label: 'Deepest' },
              ].map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      void triggerHaptic('light');
                    }}
                    className={`rounded-lg py-1.5 text-[12px] font-medium transition-colors ${
                      active ? 'bg-[#222226] text-[#FAFAFA]' : 'text-[#8E8E93] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void loadRadar(tab, true)}
              disabled={loading}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#111113] text-[#8E8E93] hover:text-[#FAFAFA] disabled:opacity-40"
              aria-label="Refresh feed"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[#00D084]' : ''}`}
                strokeWidth={1.75}
              />
            </button>
          </div>
        </section>
      )}

      {/* Clean hairline attribution & live status strip */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2">
        <AttributionBadge tier={radar?.dataTier} />
        <div className="flex items-center gap-2 font-mono-num text-[10px] text-[#98989F]">
          {(radar?.stale || radar?.cacheStatus === 'cached_snapshot') && (
            <span className="text-[#F59E0B]">
              Stale cache · {radar.cachedAt ? formatTimeAgo(radar.cachedAt) : 'snapshot'}
            </span>
          )}
          <span>
            {searchResults !== null
              ? searching
                ? 'Searching…'
                : `${activeList.length} matches`
              : loading && activeList.length === 0
                ? 'Loading…'
                : `${activeList.length} live pools`}
          </span>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <div className="m-4 rounded-2xl border border-white/[0.08] bg-[#0E0E10] p-4 text-xs">
          <div className="font-semibold text-[#FF453A]">Market Feed Unavailable</div>
          <p className="mt-1 text-[11px] text-[#8E8E93]">{error}</p>
          <button
            type="button"
            onClick={() => void loadRadar(tab, true)}
            className="mt-3 rounded-full bg-[#FAFAFA] px-4 py-1.5 text-[11px] font-semibold text-black"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {(loading || searching) && activeList.length === 0 && !error && (
        <div className="divide-y divide-white/[0.06]">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <div className="h-9 w-9 rounded-full bg-[#161619] animate-pulse-subtle" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-24 rounded bg-[#161619] animate-pulse-subtle" />
                <div className="h-2.5 w-36 rounded bg-[#111113] animate-pulse-subtle" />
              </div>
              <div className="space-y-2 text-right">
                <div className="h-3.5 w-16 rounded bg-[#161619] animate-pulse-subtle" />
                <div className="ml-auto h-2.5 w-10 rounded bg-[#111113] animate-pulse-subtle" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Native Apple Stocks / Phantom list rows */}
      {!error && activeList.length > 0 && (
        <div>
          {activeList.map((item) => (
            <TokenRow
              key={`${item.pool.poolAddress}-${item.pool.baseMint}`}
              item={item}
              onSelect={(mint, pool) => {
                void triggerHaptic('light');
                onSelectMint(mint, pool);
              }}
            />
          ))}
        </div>
      )}

      {!loading && !searching && !error && activeList.length === 0 && (
        <div className="px-6 py-12 text-center text-xs text-[#98989F]">
          No Solana pools matched your query. Paste a Base58 mint address to run a direct MRI.
        </div>
      )}
    </div>
  );
}
