import type {
  DataSourceTier,
  OhlcvCandle,
  PoolSummary,
  PoolTrade,
  SolanaMintOnChainState,
  TokenMetadata,
} from './market.js';

export type ProbeErrorKind = 'none' | 'no_route' | 'upstream_error';

export interface RoundTripProbeInput {
  sizeSol: number;
  sizeUsd: number;
  lamportsIn: number;
  buySuccess: boolean;
  buyOutAmountRaw: string | null;
  buyPriceImpactPct: number | null;
  buyRouteLabels: string[];
  sellSuccess: boolean;
  sellOutLamports: number | null;
  sellPriceImpactPct: number | null;
  sellRouteLabels: string[];
  error: string | null;
  errorKind?: ProbeErrorKind;
  httpStatus?: number | null;
}

export interface RoundTripPoint {
  sizeSol: number;
  sizeUsd: number;
  buySuccess: boolean;
  sellSuccess: boolean;
  buyPriceImpactPct: number | null;
  sellPriceImpactPct: number | null;
  roundTripLossPct: number | null;
  asymmetryRatio: number | null;
  solReturned: number | null;
  routeLabels: string[];
  error: string | null;
  errorKind?: ProbeErrorKind;
  httpStatus?: number | null;
}

export interface RoundTripAnalysis {
  available: boolean;
  solPriceUsd: number;
  points: RoundTripPoint[];
  referenceLoss1SolPct: number | null;
  maxSafeSizeSol2Pct: number | null;
  maxSafeSizeSol5Pct: number | null;
  isUnsellableTrap: boolean;
  hasAsymmetricExitTrap: boolean;
  evidenceStatus?: 'verified' | 'no_route' | 'upstream_error';
  verdict:
    | 'clean'
    | 'moderate_slippage'
    | 'steep_cliff'
    | 'asymmetric_trap'
    | 'unsellable'
    | 'evidence_unavailable'
    | 'unavailable';
}

export interface WashIndexAnalysis {
  sampleSize: number;
  uniqueTraders: number;
  uniqueTraderRatio: number;
  sizeEntropyNormalized: number;
  pingPongWalletRatio: number;
  pingPongVolumeShare: number;
  anomalousTradeRatio: number;
  burstinessIndex: number;
  washScore: number;
  classification:
    | 'organic'
    | 'mixed'
    | 'elevated_bot_activity'
    | 'severe_wash_suspected'
    | 'insufficient_data';
}

export type LiquidityProvenance = 'coingecko-pool' | 'jupiter-depth-inferred' | 'unavailable';

export interface LiquidityMicrostructureAnalysis {
  poolCount: number;
  totalLiquidityUsd: number;
  primaryPoolLiquidityUsd: number;
  primaryPoolSharePct: number;
  poolConcentrationHhi: number;
  volume24hUsd: number;
  turnoverRatio24h: number;
  parkinsonVolatilityPct: number | null;
  parkinsonAnnualizedPct: number | null;
  amihudBpsPer1kUsd: number | null;
  poolAgeHours: number | null;
  liquidityProvenance?: LiquidityProvenance;
}

export interface ForensicsAnalysis {
  tokenStandard: 'spl-token' | 'token-2022' | 'unknown';
  rpcVerified: boolean;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  hasHiddenTransferFee: boolean;
  transferFeeBps: number;
  hasPermanentDelegate: boolean;
  isNonTransferable: boolean;
  defaultAccountStateFrozen: boolean;
  hasTransferHook?: boolean;
  transferHookProgramId?: string | null;
  hasMintCloseAuthority?: boolean;
  hasConfidentialTransfer?: boolean;
  tlvVerified?: boolean;
  top10HolderPct: number | null;
  holdersCount: number | null;
  developerHoldingPct: number | null;
  sourceDiscrepancyDetected: boolean;
  discrepancyDetails: string | null;
}

export interface OnChainPreflightResult {
  executed: boolean;
  isFullSwapSimulation?: boolean;
  simulationScope?: 'executable_jupiter_swap' | 'account_load_probe_only' | 'unavailable';
  rpcSlot: number | null;
  unitsConsumed: number | null;
  programError: string | null;
  logsSample: string[];
  mode:
    | 'jupiter_swap_simulation'
    | 'rpc_mint_preflight'
    | 'skipped_no_route'
    | 'rpc_unavailable';
  durationMs: number;
}

export interface SwapGuardEnvelope {
  envelopeId: string;
  mint: string;
  connectedWallet: string;
  inputAmountLamports: string;
  expectedOutAmountRaw: string;
  minOutputAmountRaw: string;
  slippageBps: number;
  routeFingerprint: string;
  exitVerdict: 'ALLOW' | 'WARN' | 'BLOCK' | 'EVIDENCE_UNAVAILABLE';
  exitLossPct: number | null;
  quoteIssuedAt: string;
  quoteExpiresAt: string;
  txMessageHash: string;
  preflightVerified: boolean;
  preflightSlot: number | null;
  preflightUnitsConsumed: number | null;
  preflightProgramError: string | null;
  envelopeHash: string;
}

export type RiskSeverity = 'critical' | 'warning' | 'positive';

export interface RiskFlag {
  id: string;
  severity: RiskSeverity;
  pillar: 'execution' | 'custody' | 'microstructure' | 'depth';
  title: string;
  detail: string;
  metricValue?: string;
}

export type SurvivalVerdict = 'CLEAR' | 'CAUTION' | 'HAZARD' | 'CRITICAL';

export type CustodyProfile =
  | 'immutable'
  | 'centralized_issuer'
  | 'elevated_risk'
  | 'critical_trap';

export interface SurvivalScoreResult {
  score: number;
  verdict: SurvivalVerdict;
  hardCapApplied: string | null;
  custodyProfile?: CustodyProfile;
  pillars: {
    execution: number;
    custody: number;
    microstructure: number;
    depth: number;
  };
  flags: RiskFlag[];
}

export interface MriSnapshotRecord {
  id?: number;
  mint: string;
  symbol: string;
  survivalScore: number;
  verdict: SurvivalVerdict;
  liquidityUsd: number;
  washScore: number;
  referenceLoss1SolPct: number | null;
  priceUsd: number;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  hasPermanentDelegate: boolean;
  receiptSha256: string;
  createdAt: string;
}

export type AnomalyAlertType =
  | 'SCORE_DROP'
  | 'LIQUIDITY_DRAIN'
  | 'WASH_SPIKE'
  | 'EXIT_FRICTION_SPIKE'
  | 'AUTHORITY_CHANGE';

export interface SentinelAnomalyAlert {
  id?: number;
  mint: string;
  symbol: string;
  alertType: AnomalyAlertType;
  severity: 'warning' | 'critical';
  title: string;
  detail: string;
  deltaValue: number;
  createdAt: string;
}

export interface MriDriftSummary {
  previousScannedAt: string;
  scoreDelta: number;
  liquidityDeltaPct: number | null;
  washScoreDelta: number;
  rtLossDeltaPct: number | null;
  triggeredAlerts: SentinelAnomalyAlert[];
}

export interface MriHistoryResponse {
  mint: string;
  attribution: 'Data by CoinGecko API';
  snapshots: MriSnapshotRecord[];
  latestDrift: MriDriftSummary | null;
  alerts: SentinelAnomalyAlert[];
}

export interface TokenMriReport {
  mint: string;
  generatedAt: string;
  attribution: 'Data by CoinGecko API';
  dataTier: DataSourceTier;
  solPriceUsd: number;
  token: TokenMetadata;
  primaryPool: PoolSummary | null;
  pools: PoolSummary[];
  onChain: SolanaMintOnChainState;
  ohlcv: {
    timeframe: '5m' | '15m' | '1h';
    candles: OhlcvCandle[];
  };
  recentTrades: PoolTrade[];
  washIndex: WashIndexAnalysis;
  liquidity: LiquidityMicrostructureAnalysis;
  forensics: ForensicsAnalysis;
  roundTrip: RoundTripAnalysis;
  onChainPreflight?: OnChainPreflightResult;
  survival: SurvivalScoreResult;
  receiptSha256?: string;
  drift?: MriDriftSummary | null;
  cacheStatus?: 'live' | 'cached_snapshot';
  stale?: boolean;
  cachedAt?: string;
  timingsMs: {
    total: number;
    coingecko: number;
    solanaRpc: number;
    jupiter: number;
  };
}
