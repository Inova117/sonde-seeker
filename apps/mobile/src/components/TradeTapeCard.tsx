import type { PoolTrade } from '@sonde/core';
import { ExternalLink } from 'lucide-react';
import { formatCompactUsd, formatTimeAgo, shortAddress } from '../lib/format.js';

interface TradeTapeCardProps {
  trades: PoolTrade[];
  dexName?: string;
}

export function TradeTapeCard({ trades, dexName }: TradeTapeCardProps) {
  if (trades.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
            Live Swap Tape
          </div>
          <div className="text-[10px] text-[#98989F]">{dexName ?? 'Solana DEX'}</div>
        </div>
        <span className="text-[10px] text-[#98989F]">Data by CoinGecko API</span>
      </div>

      <div className="max-h-60 overflow-y-auto">
        <table className="w-full text-left font-mono-num text-[11px]">
          <thead className="sticky top-0 bg-[#131316] text-[10px] text-[#98989F]">
            <tr className="border-b border-white/[0.06]">
              <th className="px-4 py-2 font-medium">Side</th>
              <th className="px-2 py-2 text-right font-medium">USD</th>
              <th className="px-2 py-2 font-medium">Wallet</th>
              <th className="px-4 py-2 text-right font-medium">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {trades.slice(0, 20).map((tr) => (
              <tr key={tr.txHash}>
                <td className="px-4 py-2">
                  <span
                    className={`font-semibold uppercase ${
                      tr.kind === 'buy' ? 'text-[#00D084]' : 'text-[#FF453A]'
                    }`}
                  >
                    {tr.kind}
                  </span>
                  {tr.isAnomalous && (
                    <span className="ml-1 text-[9px] text-[#F59E0B]" title="Anomalous swap">
                      !
                    </span>
                  )}
                </td>
                <td className="px-2 py-2 text-right text-[#FAFAFA]">
                  {formatCompactUsd(tr.volumeUsd)}
                </td>
                <td className="px-2 py-2 text-[#8E8E93]">
                  <a
                    href={`https://solscan.io/tx/${tr.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 hover:text-[#FAFAFA]"
                  >
                    {shortAddress(tr.traderAddress, 4, 3)}
                    <ExternalLink className="h-2.5 w-2.5 opacity-50" />
                  </a>
                </td>
                <td className="px-4 py-2 text-right text-[#98989F]">
                  {formatTimeAgo(tr.timestamp)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
