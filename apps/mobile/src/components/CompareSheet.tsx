import { useState } from 'react';
import type { TokenMriReport } from '@sonde/core';
import { ArrowLeftRight, Loader2, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { formatCompactUsd } from '../lib/format.js';
import { extractSolanaMintFromInput } from '../lib/solanaAddress.js';
import { AttributionBadge } from './AttributionBadge.js';

interface CompareSheetProps {
  open: boolean;
  baseReport: TokenMriReport;
  onClose: () => void;
}

const BENCHMARKS = [
  { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'PYTH', mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3' },
];

export function CompareSheet({ open, baseReport, onClose }: CompareSheetProps) {
  const [targetInput, setTargetInput] = useState('');
  const [peerReport, setPeerReport] = useState<TokenMriReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const loadPeer = async (raw: string) => {
    const mint = extractSolanaMintFromInput(raw);
    if (!mint) {
      setError('Enter a valid Solana mint address to compare.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rep = await api.getTokenMri(mint, '15m');
      setPeerReport(rep);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare token');
    } finally {
      setLoading(false);
    }
  };

  const rows = peerReport
    ? [
        {
          label: 'Survival Score',
          a: `${baseReport.survival.score}/100`,
          b: `${peerReport.survival.score}/100`,
          aBetter: baseReport.survival.score >= peerReport.survival.score,
        },
        {
          label: '1 SOL Exit Loss',
          a:
            baseReport.roundTrip.referenceLoss1SolPct !== null
              ? `-${baseReport.roundTrip.referenceLoss1SolPct.toFixed(2)}%`
              : 'BLOCKED',
          b:
            peerReport.roundTrip.referenceLoss1SolPct !== null
              ? `-${peerReport.roundTrip.referenceLoss1SolPct.toFixed(2)}%`
              : 'BLOCKED',
          aBetter:
            (baseReport.roundTrip.referenceLoss1SolPct ?? 999) <=
            (peerReport.roundTrip.referenceLoss1SolPct ?? 999),
        },
        {
          label: 'Max Safe (≤2% RT)',
          a:
            baseReport.roundTrip.maxSafeSizeSol2Pct !== null
              ? `${baseReport.roundTrip.maxSafeSizeSol2Pct} SOL`
              : '—',
          b:
            peerReport.roundTrip.maxSafeSizeSol2Pct !== null
              ? `${peerReport.roundTrip.maxSafeSizeSol2Pct} SOL`
              : '—',
          aBetter:
            (baseReport.roundTrip.maxSafeSizeSol2Pct ?? 0) >=
            (peerReport.roundTrip.maxSafeSizeSol2Pct ?? 0),
        },
        {
          label: 'Wash-Bot Index',
          a: `${baseReport.washIndex.washScore}/100`,
          b: `${peerReport.washIndex.washScore}/100`,
          aBetter: baseReport.washIndex.washScore <= peerReport.washIndex.washScore,
        },
        {
          label: 'Reserves (USD)',
          a: formatCompactUsd(baseReport.liquidity.totalLiquidityUsd),
          b: formatCompactUsd(peerReport.liquidity.totalLiquidityUsd),
          aBetter: baseReport.liquidity.totalLiquidityUsd >= peerReport.liquidity.totalLiquidityUsd,
        },
        {
          label: 'Token Standard',
          a: baseReport.forensics.tokenStandard,
          b: peerReport.forensics.tokenStandard,
          aBetter: null,
        },
        {
          label: 'Top-10 Holders',
          a:
            baseReport.forensics.top10HolderPct !== null
              ? `${baseReport.forensics.top10HolderPct.toFixed(1)}%`
              : '—',
          b:
            peerReport.forensics.top10HolderPct !== null
              ? `${peerReport.forensics.top10HolderPct.toFixed(1)}%`
              : '—',
          aBetter:
            baseReport.forensics.top10HolderPct !== null &&
            peerReport.forensics.top10HolderPct !== null
              ? baseReport.forensics.top10HolderPct <= peerReport.forensics.top10HolderPct
              : null,
        },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 backdrop-blur-md sm:items-center">
      <div className="max-h-[90vh] w-full max-w-[440px] overflow-y-auto rounded-t-3xl border border-white/[0.09] bg-[#0E0E10] p-4 shadow-2xl sm:rounded-3xl safe-bottom">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-white">Side-by-Side MRI Compare</h3>
              <p className="text-[11px] text-slate-400">
                Benchmark {baseReport.token.symbol} against another Solana mint
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#202736] bg-[#141922] p-2 text-slate-400 hover:text-white"
            aria-label="Close comparator"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex gap-1.5">
          {BENCHMARKS.map((bm) => (
            <button
              key={bm.label}
              type="button"
              onClick={() => void loadPeer(bm.mint)}
              className="flex-1 rounded-xl border border-[#202938] bg-[#131822] py-1.5 font-mono-num text-xs font-medium text-slate-200 hover:border-emerald-500/40"
            >
              vs {bm.label}
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex gap-2">
          <input
            type="text"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadPeer(targetInput);
            }}
            placeholder="Or paste any Solana mint address…"
            className="flex-1 rounded-xl border border-[#242E3E] bg-[#11161F] px-3 py-2 font-mono-num text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void loadPeer(targetInput)}
            disabled={loading || !targetInput.trim()}
            className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40"
          >
            Compare
          </button>
        </div>

        {loading && (
          <div className="mt-4 flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            Running live 3-layer MRI on peer mint…
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {peerReport && !loading && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-[#1E2736] bg-[#0A0D12]">
            <table className="w-full text-left font-mono-num text-xs">
              <thead>
                <tr className="border-b border-[#1A2230] bg-[#10151E] text-[11px]">
                  <th className="px-3 py-2 text-slate-400">Metric</th>
                  <th className="px-3 py-2 text-right text-white">{baseReport.token.symbol}</th>
                  <th className="px-3 py-2 text-right text-sky-300">{peerReport.token.symbol}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className="border-b border-[#141B26] last:border-0">
                    <td className="px-3 py-2 font-sans text-[11px] text-slate-400">{r.label}</td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        r.aBetter === true
                          ? 'text-emerald-400'
                          : r.aBetter === false
                            ? 'text-slate-300'
                            : 'text-slate-200'
                      }`}
                    >
                      {r.a}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        r.aBetter === false
                          ? 'text-emerald-400'
                          : r.aBetter === true
                            ? 'text-slate-300'
                            : 'text-slate-200'
                      }`}
                    >
                      {r.b}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex justify-center">
          <AttributionBadge compact />
        </div>
      </div>
    </div>
  );
}
