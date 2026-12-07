const SUBSCRIPT_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

function toSubscript(n: number): string {
  return String(n)
    .split('')
    .map((d) => SUBSCRIPT_DIGITS[Number(d)] ?? d)
    .join('');
}

/**
 * Institutional financial price formatter supporting Solana long-tail sub-cent tokens
 * using compact subscript notation (e.g., 0.0000124 -> "$0.0₄124").
 */
export function formatUsdPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price) || price <= 0) {
    return '$0.00';
  }
  if (price >= 1000) {
    return `$${price.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  if (price >= 1) {
    return `$${price.toFixed(2)}`;
  }
  if (price >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  if (price >= 0.0001) {
    return `$${price.toFixed(6)}`;
  }

  const fixed = price.toFixed(12);
  const match = fixed.match(/^0\.(0+)(\d{1,4})/);
  if (match?.[1] && match[2]) {
    const zeros = match[1].length;
    return `$0.0${toSubscript(zeros)}${match[2]}`;
  }
  return `$${price.toExponential(2)}`;
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatSignedPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function shortAddress(address: string, head = 4, tail = 4): string {
  if (!address || address.length <= head + tail + 3) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function formatAgeHours(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  const days = hours / 24;
  if (days < 365) return `${Math.round(days)}d`;
  return `${(days / 365).toFixed(1)}y`;
}

export function formatTimeAgo(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

const EXPLICIT_TICKER_RE =
  /(p[e=3]n[i1!]s|f[u*]ck|sh[i1!]t|c[u*]nt|d[i1!]ck|c[o0]ck|p[o0]rn|n[i1!]gg|wh[o0]re|sl[u*]t|b[i1!]tch)/i;

/**
 * Display-only ticker sanitizer for UI feeds/demos. Never alters underlying
 * Solana mint addresses or on-chain telemetry; masks explicit profanity in live
 * memecoin symbols so mobile views remain safe for institutional & judge demos.
 */
export function sanitizeDisplayTicker(raw: string | null | undefined, fallbackMint?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return fallbackMint ? `${fallbackMint.slice(0, 4).toUpperCase()}…` : 'TOKEN';
  }
  if (EXPLICIT_TICKER_RE.test(trimmed)) {
    return fallbackMint ? `SPL-${fallbackMint.slice(0, 4).toUpperCase()}` : `${trimmed[0]}***`;
  }
  return trimmed;
}
