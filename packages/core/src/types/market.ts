export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

export type DataSourceTier = 'pro' | 'demo' | 'public';

export interface OhlcvCandle {
  /** Unix timestamp in seconds */
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface PoolTrade {
  txHash: string;
  blockNumber: number;
  timestamp: string;
  traderAddress: string;
  kind: 'buy' | 'sell';
  volumeUsd: number;
  priceUsd: number;
  isAnomalous: boolean;
}

export interface PoolSummary {
  poolAddress: string;
  name: string;
  dexId: string;
  dexName: string;
  baseMint: string;
  baseSymbol: string;
  baseName: string;
  baseImageUrl: string | null;
  quoteMint: string;
  quoteSymbol: string;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  reserveUsd: number;
  volume24hUsd: number;
  volume1hUsd: number;
  priceChange5mPct: number | null;
  priceChange1hPct: number | null;
  priceChange6hPct: number | null;
  priceChange24hPct: number | null;
  buys24h: number;
  sells24h: number;
  buyers24h: number | null;
  sellers24h: number | null;
  poolCreatedAt: string | null;
  coingeckoCoinId: string | null;
}

export interface TokenMetadata {
  mint: string;
  name: string;
  symbol: string;
  decimals: number;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  description: string | null;
  websites: string[];
  twitterHandle: string | null;
  telegramHandle: string | null;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number;
  volume24hUsd: number;
  gtScore: number | null;
  gtVerified: boolean;
  holdersCount: number | null;
  top10HolderPct: number | null;
  holders11To20Pct: number | null;
  holders21To40Pct: number | null;
  holdersRestPct: number | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
  indexerMintAuthority: string | null;
  indexerFreezeAuthority: string | null;
  indexerIsHoneypot: 'yes' | 'no' | 'unknown';
}

export interface Token2022ExtensionSummary {
  hasTransferFee: boolean;
  transferFeeBps: number;
  maxTransferFeeRaw: string | null;
  hasPermanentDelegate: boolean;
  permanentDelegateAddress: string | null;
  isNonTransferable: boolean;
  defaultAccountStateFrozen: boolean;
  hasTransferHook?: boolean;
  transferHookProgramId?: string | null;
  hasMintCloseAuthority?: boolean;
  mintCloseAuthority?: string | null;
  hasConfidentialTransfer?: boolean;
  tlvVerified?: boolean;
  tlvTruncated?: boolean;
  transferFeeStatus?: 'NONE' | 'VERIFIED' | 'UNAVAILABLE';
  activeTransferFeeEpoch?: string | null;
  newerTransferFeeEpoch?: string | null;
  clusterEpochUsed?: number | null;
  rawExtensionNames: string[];
  rawExtensionTypes?: number[];
}

export interface SolanaMintOnChainState {
  verified: boolean;
  slot: number | null;
  rpcEndpointLabel: string;
  programId: string | null;
  tokenStandard: 'spl-token' | 'token-2022' | 'unknown';
  decimals: number | null;
  supplyRaw: string | null;
  isInitialized: boolean;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  token2022Extensions: Token2022ExtensionSummary;
  error: string | null;
}

export interface RadarItem {
  pool: PoolSummary;
  turnover24h: number;
  buyPressurePct: number | null;
  poolAgeHours: number | null;
  quickSignals: Array<{
    label: string;
    tone: 'positive' | 'warning' | 'danger' | 'neutral';
  }>;
}

export interface RadarResponse {
  tab: 'trending' | 'new' | 'liquid';
  generatedAt: string;
  attribution: 'Data by CoinGecko API';
  dataTier: DataSourceTier;
  solPriceUsd: number;
  cacheStatus?: 'live' | 'cached_snapshot';
  stale?: boolean;
  cachedAt?: string;
  items: RadarItem[];
}
