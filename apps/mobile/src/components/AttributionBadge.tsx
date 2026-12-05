import type { DataSourceTier } from '@sonde/core';

interface AttributionBadgeProps {
  tier?: DataSourceTier;
  compact?: boolean;
  className?: string;
}

/**
 * Mandatory CoinGecko API attribution — rendered with clean Apple/Phantom hairline restraint
 * on every view displaying CoinGecko market or on-chain pool data.
 */
export function AttributionBadge({ tier, compact = false, className = '' }: AttributionBadgeProps) {
  return (
    <a
      href="https://www.coingecko.com/en/api"
      target="_blank"
      rel="noreferrer"
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-[#8E8E93] transition-colors hover:text-[#FAFAFA] ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#00D084]" aria-hidden="true" />
      <span>Data by CoinGecko API</span>
      {!compact && tier && (
        <span className="font-mono-num text-[9px] uppercase tracking-wider text-[#98989F]">
          · {tier}
        </span>
      )}
    </a>
  );
}
