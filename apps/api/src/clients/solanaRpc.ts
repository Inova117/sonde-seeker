import {
  SPL_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  classifyTokenStandard,
  emptyToken2022Extensions,
  parseRawSplMintAccount,
  parseToken2022Extensions,
  type SolanaMintOnChainState,
  type WalletTokenBalance,
} from '@sonde/core';
import type { AppConfig } from '../config.js';
import type { SwrCache } from '../cache.js';
import { CircuitBreaker } from '../circuitBreaker.js';

interface RpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

interface AccountInfoResult {
  context?: { slot?: number };
  value?: {
    owner?: string;
    data?:
      | [string, string]
      | {
          program?: string;
          parsed?: {
            type?: string;
            info?: {
              decimals?: number;
              freezeAuthority?: string | null;
              isInitialized?: boolean;
              mintAuthority?: string | null;
              supply?: string;
              extensions?: unknown[];
            };
          };
        };
  } | null;
}

export interface RpcSimulationResult {
  slot: number | null;
  err: unknown;
  logs: string[];
  unitsConsumed: number | null;
}

export class SolanaRpcClient {
  private readonly rpcUrl: string;
  private readonly rpcLabel: string;
  private readonly cache: SwrCache;
  private readonly breaker = new CircuitBreaker('solana-rpc', 3, 15_000);

  constructor(config: AppConfig, cache: SwrCache) {
    this.rpcUrl = config.solanaRpcUrl;
    this.cache = cache;
    try {
      this.rpcLabel = new URL(config.solanaRpcUrl).hostname;
    } catch {
      this.rpcLabel = 'custom-rpc';
    }
  }

  get circuitBreakerState() {
    return this.breaker.snapshot();
  }

  private async rpcCall<T>(method: string, params: unknown[]): Promise<T> {
    this.breaker.assertCanRequest();
    const retryDelaysMs = [900, 1800];

    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      let res: Response;
      try {
        res = await fetch(this.rpcUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'SONDE-Seeker-Terminal/2.1',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method,
            params,
          }),
          signal: AbortSignal.timeout(9_000),
        });
      } catch (err) {
        this.breaker.recordFailure();
        throw err;
      }

      if (res.status === 429 && attempt < retryDelaysMs.length) {
        await new Promise((r) => setTimeout(r, retryDelaysMs[attempt]!));
        continue;
      }

      if (res.status === 429 || res.status >= 500) {
        this.breaker.recordFailure();
        throw new Error(`Solana RPC HTTP ${res.status}`);
      }

      if (!res.ok) {
        throw new Error(`Solana RPC HTTP ${res.status}`);
      }

      const json = (await res.json()) as RpcResponse<T>;
      if (json.error) {
        if (json.error.code === 429 || json.error.code === -32005) {
          this.breaker.recordFailure();
        }
        throw new Error(`Solana RPC error ${json.error.code}: ${json.error.message}`);
      }
      if (json.result === undefined) {
        throw new Error('Solana RPC returned empty result');
      }
      this.breaker.recordSuccess();
      return json.result;
    }

    this.breaker.recordFailure();
    throw new Error('Solana RPC HTTP 429');
  }

  async simulateTransactionBase64(txBase64: string): Promise<RpcSimulationResult> {
    interface RawSimResponse {
      context?: { slot?: number };
      value?: {
        err?: unknown;
        logs?: string[] | null;
        unitsConsumed?: number | null;
      };
    }

    const res = await this.rpcCall<RawSimResponse>('simulateTransaction', [
      txBase64,
      {
        encoding: 'base64',
        sigVerify: false,
        replaceRecentBlockhash: true,
        commitment: 'confirmed',
      },
    ]);

    return {
      slot: res.context?.slot ?? null,
      err: res.value?.err ?? null,
      logs: Array.isArray(res.value?.logs) ? res.value.logs : [],
      unitsConsumed:
        typeof res.value?.unitsConsumed === 'number' ? res.value.unitsConsumed : null,
    };
  }

  async getCurrentSlot(): Promise<number | null> {
    return this.cache.getOrLoad('sol:slot', 10_000, 60_000, async () => {
      try {
        return await this.rpcCall<number>('getSlot', [{ commitment: 'confirmed' }]);
      } catch {
        return null;
      }
    });
  }

  /**
   * Direct cryptographic on-chain verification of a Solana SPL / Token-2022 mint account.
   * Fetches raw base64 account bytes and walks the binary Token-2022 TLV buffer directly
   * with zero reliance on third-party security indexers.
   */
  async inspectMintAccount(mint: string): Promise<SolanaMintOnChainState> {
    return this.cache.getOrLoad(`sol:mint:${mint}`, 45_000, 300_000, async () => {
      try {
        const result = await this.rpcCall<AccountInfoResult>('getAccountInfo', [
          mint,
          { encoding: 'base64', commitment: 'confirmed' },
        ]);

        const slot = result.context?.slot ?? null;
        const value = result.value;

        if (!value) {
          return {
            verified: false,
            slot,
            rpcEndpointLabel: this.rpcLabel,
            programId: null,
            tokenStandard: 'unknown',
            decimals: null,
            supplyRaw: null,
            isInitialized: false,
            mintAuthority: null,
            freezeAuthority: null,
            token2022Extensions: emptyToken2022Extensions(),
            error: 'Mint account not found on Solana Mainnet.',
          };
        }

        const programId = value.owner ?? null;
        const tokenStandard = classifyTokenStandard(programId);

        // Preferred path: Direct binary SPL Mint + Token-2022 TLV decode from base64 bytes
        if (Array.isArray(value.data) && typeof value.data[0] === 'string') {
          const rawBytes = new Uint8Array(Buffer.from(value.data[0], 'base64'));
          const decoded = parseRawSplMintAccount(rawBytes);
          if (decoded) {
            return {
              verified: true,
              slot,
              rpcEndpointLabel: this.rpcLabel,
              programId,
              tokenStandard,
              decimals: decoded.decimals,
              supplyRaw: decoded.supplyRaw,
              isInitialized: decoded.isInitialized,
              mintAuthority: decoded.mintAuthority,
              freezeAuthority: decoded.freezeAuthority,
              token2022Extensions: decoded.token2022Extensions,
              error: null,
            };
          }
        }

        // Compatibility fallback for jsonParsed payloads
        const info = !Array.isArray(value.data) ? value.data?.parsed?.info : undefined;
        if (!info) {
          return {
            verified: false,
            slot,
            rpcEndpointLabel: this.rpcLabel,
            programId,
            tokenStandard,
            decimals: null,
            supplyRaw: null,
            isInitialized: false,
            mintAuthority: null,
            freezeAuthority: null,
            token2022Extensions: emptyToken2022Extensions(),
            error: 'Account exists on Solana but is not a valid SPL / Token-2022 mint.',
          };
        }

        return {
          verified: true,
          slot,
          rpcEndpointLabel: this.rpcLabel,
          programId,
          tokenStandard,
          decimals: typeof info.decimals === 'number' ? info.decimals : null,
          supplyRaw: typeof info.supply === 'string' ? info.supply : null,
          isInitialized: Boolean(info.isInitialized),
          mintAuthority: typeof info.mintAuthority === 'string' ? info.mintAuthority : null,
          freezeAuthority: typeof info.freezeAuthority === 'string' ? info.freezeAuthority : null,
          token2022Extensions: parseToken2022Extensions(info.extensions),
          error: null,
        };
      } catch (err) {
        return {
          verified: false,
          slot: null,
          rpcEndpointLabel: this.rpcLabel,
          programId: null,
          tokenStandard: 'unknown',
          decimals: null,
          supplyRaw: null,
          isInitialized: false,
          mintAuthority: null,
          freezeAuthority: null,
          token2022Extensions: emptyToken2022Extensions(),
          error: err instanceof Error ? err.message : 'Solana RPC request failed',
        };
      }
    });
  }

  /**
   * Fetches native SOL balance plus all non-zero SPL Token & Token-2022 holdings
   * for any Solana wallet directly from Solana Mainnet-Beta RPC.
   */
  async getWalletTokenHoldings(ownerAddress: string): Promise<{
    slot: number | null;
    nativeSolBalance: number;
    holdings: WalletTokenBalance[];
  }> {
    return this.cache.getOrLoad(`sol:wallet:${ownerAddress}`, 20_000, 90_000, async () => {
      interface BalanceRes {
        context?: { slot?: number };
        value?: number;
      }
      interface TokenAccountsRes {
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

      const [balRes, splRes, t22Res] = await Promise.all([
        this.rpcCall<BalanceRes>('getBalance', [ownerAddress, { commitment: 'confirmed' }]),
        this.rpcCall<TokenAccountsRes>('getTokenAccountsByOwner', [
          ownerAddress,
          { programId: SPL_TOKEN_PROGRAM_ID },
          { encoding: 'jsonParsed', commitment: 'confirmed' },
        ]).catch(() => ({ value: [] }) as TokenAccountsRes),
        this.rpcCall<TokenAccountsRes>('getTokenAccountsByOwner', [
          ownerAddress,
          { programId: TOKEN_2022_PROGRAM_ID },
          { encoding: 'jsonParsed', commitment: 'confirmed' },
        ]).catch(() => ({ value: [] }) as TokenAccountsRes),
      ]);

      const slot = balRes.context?.slot ?? splRes.context?.slot ?? t22Res.context?.slot ?? null;
      const nativeSolBalance = (balRes.value ?? 0) / 1_000_000_000;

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

      const ingest = (
        res: TokenAccountsRes,
        standard: 'spl-token' | 'token-2022'
      ) => {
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
            typeof amt.uiAmount === 'number'
              ? amt.uiAmount
              : Number(amt.uiAmountString ?? 0);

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

      const holdings: WalletTokenBalance[] = Array.from(byMint.values()).map((h) => ({
        mint: h.mint,
        tokenStandard: h.tokenStandard,
        amountRaw: h.amountRawBig.toString(),
        decimals: h.decimals,
        uiAmount: h.uiAmount,
      }));

      return { slot, nativeSolBalance, holdings };
    });
  }
}
