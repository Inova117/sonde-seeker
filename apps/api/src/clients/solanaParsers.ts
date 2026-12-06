import {
  emptyToken2022Extensions,
  type SolanaMintOnChainState,
  type WalletTokenBalance,
} from '@sonde/core';

export interface TokenAccountsRpcResult {
  context?: { slot?: number };
  value?: Array<{
    account?: {
      data?: {
        parsed?: {
          info?: {
            mint?: string;
            tokenAmount?: {
              amount?: string;
              decimals?: number;
              uiAmount?: number | null;
              uiAmountString?: string;
            };
          };
        };
      };
    };
  }>;
}

export function buildUnverifiedMintState(params: {
  slot: number | null;
  rpcEndpointLabel: string;
  programId?: string | null;
  tokenStandard?: 'spl-token' | 'token-2022' | 'unknown';
  error: string;
}): SolanaMintOnChainState {
  return {
    verified: false,
    slot: params.slot,
    rpcEndpointLabel: params.rpcEndpointLabel,
    programId: params.programId ?? null,
    tokenStandard: params.tokenStandard ?? 'unknown',
    decimals: null,
    supplyRaw: null,
    isInitialized: false,
    mintAuthority: null,
    freezeAuthority: null,
    token2022Extensions: emptyToken2022Extensions(),
    error: params.error,
  };
}

export function aggregateWalletHoldings(
  splRes: TokenAccountsRpcResult,
  t22Res: TokenAccountsRpcResult
): WalletTokenBalance[] {
  const byMint = new Map<
    string,
    {
      mint: string;
      tokenStandard: 'spl-token' | 'token-2022';
      amountRawBig: bigint;
      decimals: number;
      uiAmount: number;
    }
  >();

  const ingest = (res: TokenAccountsRpcResult, standard: 'spl-token' | 'token-2022') => {
    for (const item of res.value ?? []) {
      const info = item.account?.data?.parsed?.info;
      const mint = info?.mint;
      const amt = info?.tokenAmount;
      if (!mint || !amt?.amount) continue;
      let rawBig = 0n;
      try {
        rawBig = BigInt(amt.amount);
      } catch {
        continue;
      }
      if (rawBig <= 0n) continue;
      const decimals = typeof amt.decimals === 'number' ? amt.decimals : 0;
      const ui =
        typeof amt.uiAmount === 'number' ? amt.uiAmount : Number(amt.uiAmountString ?? 0);

      const existing = byMint.get(mint);
      if (existing) {
        existing.amountRawBig += rawBig;
        existing.uiAmount += Number.isFinite(ui) ? ui : 0;
      } else {
        byMint.set(mint, {
          mint,
          tokenStandard: standard,
          amountRawBig: rawBig,
          decimals,
          uiAmount: Number.isFinite(ui) ? ui : 0,
        });
      }
    }
  };

  ingest(splRes, 'spl-token');
  ingest(t22Res, 'token-2022');

  return Array.from(byMint.values()).map((h) => ({
    mint: h.mint,
    tokenStandard: h.tokenStandard,
    amountRaw: h.amountRawBig.toString(),
    decimals: h.decimals,
    uiAmount: h.uiAmount,
  }));
}
