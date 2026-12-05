import {
  SPL_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  type ForensicsAnalysis,
  type SolanaMintOnChainState,
  type Token2022ExtensionSummary,
  type TokenMetadata,
} from '../types.js';

export function emptyToken2022Extensions(): Token2022ExtensionSummary {
  return {
    hasTransferFee: false,
    transferFeeBps: 0,
    maxTransferFeeRaw: null,
    hasPermanentDelegate: false,
    permanentDelegateAddress: null,
    isNonTransferable: false,
    defaultAccountStateFrozen: false,
    hasTransferHook: false,
    transferHookProgramId: null,
    hasMintCloseAuthority: false,
    mintCloseAuthority: null,
    hasConfidentialTransfer: false,
    tlvVerified: false,
    rawExtensionNames: [],
    rawExtensionTypes: [],
  };
}

interface RawExtension {
  extension?: string;
  state?: Record<string, unknown>;
}

/**
 * Parses Solana Mainnet `getAccountInfo(mint, { encoding: 'jsonParsed' })`
 * Token-2022 extensions cleanly and defensively.
 */
export function parseToken2022Extensions(rawExtensions: unknown): Token2022ExtensionSummary {
  const summary = emptyToken2022Extensions();
  if (!Array.isArray(rawExtensions)) return summary;

  for (const item of rawExtensions as RawExtension[]) {
    if (!item || typeof item.extension !== 'string') continue;
    summary.rawExtensionNames.push(item.extension);
    const state = item.state ?? {};

    if (item.extension === 'transferFeeConfig') {
      const newer = (state.newerTransferFee ?? state.olderTransferFee) as
        | { transferFeeBasisPoints?: number; maximumFee?: string | number }
        | undefined;
      const bps = Number(newer?.transferFeeBasisPoints ?? 0);
      if (Number.isFinite(bps) && bps > 0) {
        summary.hasTransferFee = true;
        summary.transferFeeBps = bps;
        summary.maxTransferFeeRaw =
          newer?.maximumFee !== undefined ? String(newer.maximumFee) : null;
      }
    }

    if (item.extension === 'permanentDelegate') {
      const delegate = typeof state.delegate === 'string' ? state.delegate : null;
      if (delegate && delegate.length > 0) {
        summary.hasPermanentDelegate = true;
        summary.permanentDelegateAddress = delegate;
      }
    }

    if (item.extension === 'nonTransferable') {
      summary.isNonTransferable = true;
    }

    if (item.extension === 'defaultAccountState') {
      const accountState = typeof state.state === 'string' ? state.state.toLowerCase() : '';
      if (accountState === 'frozen') {
        summary.defaultAccountStateFrozen = true;
      }
    }

    if (item.extension === 'transferHook') {
      const programId = typeof state.programId === 'string' ? state.programId : null;
      if (programId && programId.length > 0) {
        summary.hasTransferHook = true;
        summary.transferHookProgramId = programId;
      }
    }

    if (item.extension === 'mintCloseAuthority') {
      const closeAuth = typeof state.closeAuthority === 'string' ? state.closeAuthority : null;
      if (closeAuth && closeAuth.length > 0) {
        summary.hasMintCloseAuthority = true;
        summary.mintCloseAuthority = closeAuth;
      }
    }

    if (item.extension === 'confidentialTransferMint') {
      summary.hasConfidentialTransfer = true;
    }
  }

  return summary;
}

export function classifyTokenStandard(programId: string | null): 'spl-token' | 'token-2022' | 'unknown' {
  if (programId === SPL_TOKEN_PROGRAM_ID) return 'spl-token';
  if (programId === TOKEN_2022_PROGRAM_ID) return 'token-2022';
  return 'unknown';
}

/**
 * Dual-source cryptographic cross-verification:
 * Prefers direct Solana Mainnet RPC state for mint/freeze authority & Token-2022 extensions,
 * and flags any discrepancy against CoinGecko's indexed authority metadata.
 */
export function analyzeForensics(
  onChain: SolanaMintOnChainState,
  token: TokenMetadata
): ForensicsAnalysis {
  const rpcMintActive = onChain.verified ? onChain.mintAuthority !== null : null;
  const rpcFreezeActive = onChain.verified ? onChain.freezeAuthority !== null : null;

  const indexerMintActive =
    token.indexerMintAuthority === null
      ? false
      : token.indexerMintAuthority.length > 0;
  const indexerFreezeActive =
    token.indexerFreezeAuthority === null
      ? false
      : token.indexerFreezeAuthority.length > 0;

  const mintAuthorityActive = rpcMintActive !== null ? rpcMintActive : indexerMintActive;
  const freezeAuthorityActive = rpcFreezeActive !== null ? rpcFreezeActive : indexerFreezeActive;

  const discrepancies: string[] = [];
  if (onChain.verified) {
    if (rpcMintActive !== indexerMintActive) {
      discrepancies.push(
        `Mint authority mismatch: Solana RPC reports ${rpcMintActive ? 'ACTIVE' : 'REVOKED'}, indexer reports ${indexerMintActive ? 'ACTIVE' : 'REVOKED'}.`
      );
    }
    if (rpcFreezeActive !== indexerFreezeActive) {
      discrepancies.push(
        `Freeze authority mismatch: Solana RPC reports ${rpcFreezeActive ? 'ACTIVE' : 'REVOKED'}, indexer reports ${indexerFreezeActive ? 'ACTIVE' : 'REVOKED'}.`
      );
    }
  }

  const ext = onChain.token2022Extensions;

  return {
    tokenStandard: onChain.tokenStandard,
    rpcVerified: onChain.verified,
    mintAuthorityActive,
    freezeAuthorityActive,
    hasHiddenTransferFee: ext.hasTransferFee,
    transferFeeBps: ext.transferFeeBps,
    hasPermanentDelegate: ext.hasPermanentDelegate,
    isNonTransferable: ext.isNonTransferable,
    defaultAccountStateFrozen: ext.defaultAccountStateFrozen,
    hasTransferHook: Boolean(ext.hasTransferHook),
    transferHookProgramId: ext.transferHookProgramId ?? null,
    hasMintCloseAuthority: Boolean(ext.hasMintCloseAuthority),
    hasConfidentialTransfer: Boolean(ext.hasConfidentialTransfer),
    tlvVerified: Boolean(ext.tlvVerified),
    top10HolderPct: token.top10HolderPct,
    holdersCount: token.holdersCount,
    developerHoldingPct: token.developerHoldingPct,
    sourceDiscrepancyDetected: discrepancies.length > 0,
    discrepancyDetails: discrepancies.length > 0 ? discrepancies.join(' ') : null,
  };
}
