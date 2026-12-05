import type { OhlcvCandle, PoolSummary, PoolTrade, TokenMetadata } from '@sonde/core';

export interface IncludedEntity {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
}

export interface RawPoolResource {
  id: string;
  type: string;
  attributes: {
    address: string;
    name: string;
    pool_created_at?: string | null;
    base_token_price_usd?: string | null;
    fdv_usd?: string | null;
    market_cap_usd?: string | null;
    reserve_in_usd?: string | null;
    price_change_percentage?: {
      m5?: string | null;
      h1?: string | null;
      h6?: string | null;
      h24?: string | null;
    };
    volume_usd?: {
      m5?: string | null;
      h1?: string | null;
      h6?: string | null;
      h24?: string | null;
    };
    transactions?: {
      h24?: {
        buys?: number;
        sells?: number;
        buyers?: number | null;
        sellers?: number | null;
      };
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

export interface RawTradeResource {
  attributes?: {
    tx_hash?: string;
    block_number?: number;
    block_timestamp?: string;
    tx_from_address?: string;
    kind?: string;
    volume_in_usd?: string;
    price_from_in_usd?: string;
    price_to_in_usd?: string;
    is_anomalous?: boolean;
  };
}

export interface RawV3ContractResponse {
  id?: string;
  symbol?: string;
  name?: string;
  image?: { large?: string; small?: string };
  description?: { en?: string };
  links?: {
    homepage?: string[];
    twitter_screen_name?: string;
    telegram_channel_identifier?: string;
  };
  market_data?: {
    current_price?: { usd?: number };
    market_cap?: { usd?: number };
    fully_diluted_valuation?: { usd?: number };
    total_volume?: { usd?: number };
  };
}

const DEX_DISPLAY_NAMES: Record<string, string> = {
  raydium: 'Raydium',
  'raydium-clmm': 'Raydium CLMM',
  'raydium-cpmm': 'Raydium CPMM',
  orca: 'Orca Whirlpool',
  meteora: 'Meteora',
  'meteora-dlmm': 'Meteora DLMM',
  pumpswap: 'PumpSwap',
  'pump-fun': 'Pump.fun',
  fluxbeam: 'FluxBeam',
  lifinity: 'Lifinity',
  phoenix: 'Phoenix',
};

export function toNum(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function toNullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stripSolanaPrefix(id: string | undefined): string {
  if (!id) return '';
  return id.startsWith('solana_') ? id.slice('solana_'.length) : id;
}

function prettifyDexName(dexId: string): string {
  return (
    DEX_DISPLAY_NAMES[dexId] ??
    dexId.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function mapRawPools(
  rawPools: RawPoolResource[],
  included: IncludedEntity[] = []
): PoolSummary[] {
  const tokenById = new Map<string, Record<string, unknown>>();
  const dexById = new Map<string, Record<string, unknown>>();

  for (const inc of included) {
    if (inc.type === 'token' && inc.attributes) tokenById.set(inc.id, inc.attributes);
    else if (inc.type === 'dex' && inc.attributes) dexById.set(inc.id, inc.attributes);
  }

  return rawPools.map((pool) => {
    const a = pool.attributes;
    const baseId = pool.relationships?.base_token?.data?.id ?? '';
    const quoteId = pool.relationships?.quote_token?.data?.id ?? '';
    const dexId = pool.relationships?.dex?.data?.id ?? 'solana-dex';

    const baseAttrs = tokenById.get(baseId);
    const quoteAttrs = tokenById.get(quoteId);
    const dexAttrs = dexById.get(dexId);

    const pairParts = (a.name ?? '').split('/').map((s) => s.trim());
    const baseSymbol =
      (typeof baseAttrs?.symbol === 'string' && baseAttrs.symbol) || pairParts[0] || 'UNKNOWN';
    const baseName = (typeof baseAttrs?.name === 'string' && baseAttrs.name) || baseSymbol;
    const quoteSymbol =
      (typeof quoteAttrs?.symbol === 'string' && quoteAttrs.symbol) || pairParts[1] || 'SOL';
    const dexName =
      (typeof dexAttrs?.name === 'string' && dexAttrs.name) || prettifyDexName(dexId);

    const rawImg = typeof baseAttrs?.image_url === 'string' ? baseAttrs.image_url : null;
    const baseImageUrl = rawImg && rawImg !== 'missing.png' ? rawImg : null;

    return {
      poolAddress: a.address,
      name: a.name,
      dexId,
      dexName,
      baseMint: stripSolanaPrefix(baseId),
      baseSymbol,
      baseName,
      baseImageUrl,
      quoteMint: stripSolanaPrefix(quoteId),
      quoteSymbol,
      priceUsd: toNum(a.base_token_price_usd),
      fdvUsd: toNullableNum(a.fdv_usd),
      marketCapUsd: toNullableNum(a.market_cap_usd),
      reserveUsd: toNum(a.reserve_in_usd),
      volume24hUsd: toNum(a.volume_usd?.h24),
      volume1hUsd: toNum(a.volume_usd?.h1),
      priceChange5mPct: toNullableNum(a.price_change_percentage?.m5),
      priceChange1hPct: toNullableNum(a.price_change_percentage?.h1),
      priceChange6hPct: toNullableNum(a.price_change_percentage?.h6),
      priceChange24hPct: toNullableNum(a.price_change_percentage?.h24),
      buys24h: a.transactions?.h24?.buys ?? 0,
      sells24h: a.transactions?.h24?.sells ?? 0,
      buyers24h: a.transactions?.h24?.buyers ?? null,
      sellers24h: a.transactions?.h24?.sellers ?? null,
      poolCreatedAt: a.pool_created_at ?? null,
      coingeckoCoinId:
        typeof baseAttrs?.coingecko_coin_id === 'string' ? baseAttrs.coingecko_coin_id : null,
    };
  });
}

export function mapOnchainTokenMetadata(
  mint: string,
  t: Record<string, unknown>,
  info: Record<string, unknown>
): TokenMetadata {
  const holders = (info.holders as Record<string, unknown> | undefined) ?? {};
  const dist = (holders.distribution_percentage as Record<string, unknown> | undefined) ?? {};
  const rawImg =
    (typeof info.image_url === 'string' && info.image_url) ||
    (typeof t.image_url === 'string' && t.image_url) ||
    null;

  const honeypotRaw = info.is_honeypot;
  let indexerIsHoneypot: 'yes' | 'no' | 'unknown' = 'unknown';
  if (honeypotRaw === true || honeypotRaw === 'yes') indexerIsHoneypot = 'yes';
  else if (honeypotRaw === false || honeypotRaw === 'no') indexerIsHoneypot = 'no';

  const volObj = (t.volume_usd as Record<string, unknown> | undefined) ?? {};

  return {
    mint,
    name: String(t.name ?? info.name ?? 'Unknown Token'),
    symbol: String(t.symbol ?? info.symbol ?? 'TOKEN'),
    decimals: toNum(t.decimals ?? info.decimals, 6),
    imageUrl: rawImg && rawImg !== 'missing.png' ? rawImg : null,
    coingeckoCoinId:
      typeof t.coingecko_coin_id === 'string'
        ? t.coingecko_coin_id
        : typeof info.coingecko_coin_id === 'string'
          ? info.coingecko_coin_id
          : null,
    description:
      typeof info.description === 'string' && info.description.trim()
        ? info.description.trim()
        : null,
    websites: Array.isArray(info.websites)
      ? info.websites.filter((w): w is string => typeof w === 'string' && w.startsWith('http'))
      : [],
    twitterHandle: typeof info.twitter_handle === 'string' ? info.twitter_handle : null,
    telegramHandle: typeof info.telegram_handle === 'string' ? info.telegram_handle : null,
    priceUsd: toNum(t.price_usd),
    fdvUsd: toNullableNum(t.fdv_usd),
    marketCapUsd: toNullableNum(t.market_cap_usd),
    totalReserveUsd: toNum(t.total_reserve_in_usd),
    volume24hUsd: toNum(volObj.h24),
    gtScore: toNullableNum(info.gt_score),
    gtVerified: Boolean(info.gt_verified),
    holdersCount: toNullableNum(holders.count),
    top10HolderPct: toNullableNum(dist.top_10),
    holders11To20Pct: toNullableNum(dist['11_20']),
    holders21To40Pct: toNullableNum(dist['21_40']),
    holdersRestPct: toNullableNum(dist.rest),
    developerAddress: typeof info.developer_address === 'string' ? info.developer_address : null,
    developerHoldingPct: toNullableNum(info.developer_holding_percentage),
    indexerMintAuthority: typeof info.mint_authority === 'string' ? info.mint_authority : null,
    indexerFreezeAuthority:
      typeof info.freeze_authority === 'string' ? info.freeze_authority : null,
    indexerIsHoneypot,
  };
}

export function mapFallbackTokenFromPools(mint: string, cachedPools: PoolSummary[]): TokenMetadata {
  const primary = cachedPools[0]!;
  return {
    mint,
    name: primary.baseName,
    symbol: primary.baseSymbol,
    decimals: 6,
    imageUrl: primary.baseImageUrl,
    coingeckoCoinId: primary.coingeckoCoinId,
    description: null,
    websites: [],
    twitterHandle: null,
    telegramHandle: null,
    priceUsd: primary.priceUsd,
    fdvUsd: primary.fdvUsd,
    marketCapUsd: primary.marketCapUsd,
    totalReserveUsd: cachedPools.reduce((s, p) => s + p.reserveUsd, 0),
    volume24hUsd: cachedPools.reduce((s, p) => s + p.volume24hUsd, 0),
    gtScore: null,
    gtVerified: false,
    holdersCount: null,
    top10HolderPct: null,
    holders11To20Pct: null,
    holders21To40Pct: null,
    holdersRestPct: null,
    developerAddress: null,
    developerHoldingPct: null,
    indexerMintAuthority: null,
    indexerFreezeAuthority: null,
    indexerIsHoneypot: 'unknown',
  };
}

export function mapV3ContractToken(mint: string, v3Coin: RawV3ContractResponse): TokenMetadata {
  const md = v3Coin.market_data ?? {};
  return {
    mint,
    name: v3Coin.name ?? 'Solana Token',
    symbol: (v3Coin.symbol ?? 'TOKEN').toUpperCase(),
    decimals: 6,
    imageUrl: v3Coin.image?.large ?? v3Coin.image?.small ?? null,
    coingeckoCoinId: v3Coin.id ?? null,
    description: v3Coin.description?.en ? v3Coin.description.en.slice(0, 400) : null,
    websites: (v3Coin.links?.homepage ?? []).filter(
      (u) => typeof u === 'string' && u.startsWith('http')
    ),
    twitterHandle: v3Coin.links?.twitter_screen_name || null,
    telegramHandle: v3Coin.links?.telegram_channel_identifier || null,
    priceUsd: toNum(md.current_price?.usd, 0),
    fdvUsd: toNullableNum(md.fully_diluted_valuation?.usd),
    marketCapUsd: toNullableNum(md.market_cap?.usd),
    totalReserveUsd: 0,
    volume24hUsd: toNum(md.total_volume?.usd, 0),
    gtScore: null,
    gtVerified: Boolean(v3Coin.id),
    holdersCount: null,
    top10HolderPct: null,
    holders11To20Pct: null,
    holders21To40Pct: null,
    holdersRestPct: null,
    developerAddress: null,
    developerHoldingPct: null,
    indexerMintAuthority: null,
    indexerFreezeAuthority: null,
    indexerIsHoneypot: 'unknown',
  };
}

export function mapOhlcvList(list: number[][]): OhlcvCandle[] {
  return list
    .filter((row): row is [number, number, number, number, number, number] => row.length >= 6)
    .map(([timestamp, open, high, low, close, volumeUsd]) => ({
      timestamp,
      open: toNum(open),
      high: toNum(high),
      low: toNum(low),
      close: toNum(close),
      volumeUsd: toNum(volumeUsd),
    }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function mapRawTrades(rawTrades: RawTradeResource[]): PoolTrade[] {
  return rawTrades
    .map((item) => {
      const a = item.attributes ?? {};
      const kind: 'buy' | 'sell' = a.kind === 'sell' ? 'sell' : 'buy';
      const priceUsd = kind === 'buy' ? toNum(a.price_to_in_usd) : toNum(a.price_from_in_usd);
      return {
        txHash: a.tx_hash ?? '',
        blockNumber: toNum(a.block_number),
        timestamp: a.block_timestamp ?? '',
        traderAddress: a.tx_from_address ?? '',
        kind,
        volumeUsd: toNum(a.volume_in_usd),
        priceUsd,
        isAnomalous: Boolean(a.is_anomalous),
      };
    })
    .filter((t) => t.txHash.length > 0 && t.volumeUsd > 0);
}
