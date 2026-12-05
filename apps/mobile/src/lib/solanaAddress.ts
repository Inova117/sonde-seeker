const BASE58_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_SCAN_RE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

export function isValidSolanaAddress(value: string): boolean {
  return BASE58_ADDRESS_RE.test(value);
}

/**
 * Zero-dependency Solana mint / wallet address extractor supporting raw Base58 addresses,
 * `solana:` Solana Pay URIs, and Solscan / Birdeye / DexScreener / GeckoTerminal URLs.
 * Kept separate from `@solana/web3.js` so the initial mobile JS bundle stays tiny.
 */
export function extractSolanaMintFromInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  try {
    if (
      trimmed.startsWith('solana:') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://')
    ) {
      const normalized = trimmed.startsWith('solana:')
        ? trimmed.replace(/^solana:/, 'https://solana.pay/')
        : trimmed;
      const url = new URL(normalized);
      const splToken = url.searchParams.get('spl-token') ?? url.searchParams.get('mint');
      if (splToken && isValidSolanaAddress(splToken)) {
        return splToken;
      }
    }
  } catch {
    // ignore URL parse error and fall through to Base58 scan
  }

  const matches = trimmed.match(BASE58_SCAN_RE) ?? [];
  for (const candidate of matches) {
    if (isValidSolanaAddress(candidate)) {
      return candidate;
    }
  }
  return null;
}
