import type { DataSourceTier } from './market.js';
import type { SurvivalVerdict } from './analysis.js';

export interface WalletTokenBalance {
  mint: string;
  tokenStandard: 'spl-token' | 'token-2022';
  amountRaw: string;
  decimals: number;
  uiAmount: number;
}

export type WalletPositionRiskLevel = 'clean' | 'caution' | 'illiquid' | 'hazard' | 'toxic';

export interface WalletPositionMri {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  tokenStandard: 'spl-token' | 'token-2022';
  uiAmount: number;
  priceUsd: number | null;
  paperValueUsd: number | null;
  realExitValueUsd: number | null;
  exitSolReturned: number | null;
  exitHaircutPct: number | null;
  sellable: boolean;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  hasPermanentDelegate: boolean;
  isNonTransferable: boolean;
  transferFeeBps: number;
  riskLevel: WalletPositionRiskLevel;
  riskReasons: string[];
}

export interface WalletPortfolioMriReport {
  address: string;
  generatedAt: string;
  attribution: 'Data by CoinGecko API';
  dataTier: DataSourceTier;
  solanaSlot: number | null;
  solPriceUsd: number;
  nativeSolBalance: number;
  nativeSolValueUsd: number;
  totalSplAccountCount: number;
  inspectedPositionCount: number;
  totalTokenAccounts: number;
  scannedCount: number;
  unpricedCount: number;
  totalPaperValueUsd: number;
  totalRealExitValueUsd: number;
  hiddenExitHaircutUsd: number;
  portfolioHaircutPct: number;
  trappedToxicValueUsd: number;
  toxicPositionsCount: number;
  hazardPositionsCount: number;
  portfolioHealthScore: number;
  positions: WalletPositionMri[];
}

export interface GuardrailPolicy {
  minSafetyScore: number;
  maxFrictionBps: number;
  maxWashScore: number;
  blockToken2022PermanentDelegate: boolean;
  blockActiveMintAuthority: boolean;
  blockActiveFreezeAuthority: boolean;
}

export type GuardrailDecision = 'ALLOW' | 'WARN' | 'BLOCK';

export interface GuardrailViolation {
  rule: string;
  severity: 'block' | 'warn';
  message: string;
  measured: string;
  threshold: string;
}

export interface GuardrailEvaluationResult {
  mint: string;
  symbol: string;
  tradeSizeSol: number;
  decision: GuardrailDecision;
  survivalScore: number;
  verdict: SurvivalVerdict;
  estimatedFrictionBps: number | null;
  maxSafeSol2Pct: number | null;
  maxSafeSol5Pct: number | null;
  policy: GuardrailPolicy;
  violations: GuardrailViolation[];
  receiptSha256: string;
  solanaSlot: number | null;
  attribution: 'Data by CoinGecko API';
  evaluatedAt: string;
}
