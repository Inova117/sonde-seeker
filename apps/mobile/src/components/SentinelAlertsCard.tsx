import type { SentinelAnomalyAlert } from '@sonde/core';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { formatTimeAgo, sanitizeDisplayTicker } from '../lib/format.js';

interface SentinelAlertsCardProps {
  alerts: SentinelAnomalyAlert[];
  onSelectMint: (mint: string) => void;
}

export function SentinelAlertsCard({ alerts, onSelectMint }: SentinelAlertsCardProps) {
  return (
    <div
      aria-live="polite"
      className="rounded-2xl border border-white/[0.07] bg-[#0E0E10]"
    >
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
          Drift &amp; Anomaly Feed
        </span>
        <span className="font-mono-num text-[10px] text-[#98989F]">SQLite WAL · {alerts.length}</span>
      </div>

      {alerts.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-[#98989F]">
          No risk drift anomalies detected yet. Re-scan guarded tokens to stream score drops, liquidity drains, and wash spikes live.
        </p>
      ) : (
        <div className="max-h-56 divide-y divide-white/[0.06] overflow-y-auto">
          {alerts.slice(0, 12).map((al, i) => (
            <button
              key={`${al.id ?? i}-${al.createdAt}`}
              type="button"
              onClick={() => onSelectMint(al.mint)}
              className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.025]"
            >
              {al.severity === 'critical' ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF453A]" strokeWidth={1.75} />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" strokeWidth={1.75} />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[#FAFAFA]">
                    {sanitizeDisplayTicker(al.symbol, al.mint)} · {al.title}
                  </span>
                  <span className="shrink-0 font-mono-num text-[10px] text-[#98989F]">
                    {formatTimeAgo(al.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#8E8E93]">{al.detail}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
