import {
  SPL_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  classifyTokenStandard,
  parseRawSplMintAccount,
  parseToken2022Extensions,
  type SolanaMintOnChainState,
  type WalletTokenBalance,
} from '@sonde/core';
import type { AppConfig } from '../config.js';
import { BoundedLruCache, type SwrCache } from '../cache.js';
import { CircuitBreaker } from '../circuitBreaker.js';
import {
  aggregateWalletHoldings,
  buildUnverifiedMintState,
  type TokenAccountsRpcResult,
} from './solanaParsers.js';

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
  errFieldPresent?: boolean;
  logs: string[];
  unitsConsumed: number | null;
}

export class SolanaRpcClient {
  private readonly rpcUrl: string;
  private readonly rpcLabel: string;
  private readonly cache: SwrCache;
  private readonly breaker = new CircuitBreaker('solana-rpc', 3, 15_000);
  private readonly mintStateCache = new BoundedLruCache<string, SolanaMintOnChainState>(
    300,
    5 * 60_000
  );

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

  get mintCacheMetrics() {
    return this.mintStateCache.metrics();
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
            'User-Agent': 'SONDE-Seeker-Terminal/2.3',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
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

  async simulateTransactionBase64(
    txBase64: string,
    options: { replaceRecentBlockhash?: boolean } = {}
  ): Promise<RpcSimulationResult> {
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
        replaceRecentBlockhash: options.replaceRecentBlockhash ?? true,
        commitment: 'confirmed',
      },
    ]);

    const val = res.value;
    const hasLiteralErrKey =
      val !== null && val !== undefined && Object.prototype.hasOwnProperty.call(val, 'err');
    const errValue = hasLiteralErrKey ? val.err : 'MISSING_SIMULATION_ERR_FIELD';

    return {
      slot: res.context?.slot ?? null,
      err: errValue,
      errFieldPresent: hasLiteralErrKey,
      logs: Array.isArray(val?.logs) ? val.logs : [],
      unitsConsumed: typeof val?.unitsConsumed === 'number' ? val.unitsConsumed : null,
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

  async getCurrentEpoch(options: { bypassCache?: boolean } = {}): Promise<number | null> {
    const loader = async (): Promise<number | null> => {
      try {
        const info = await this.rpcCall<{ epoch?: number }>('getEpochInfo', [
          { commitment: 'confirmed' },
        ]);
        return typeof info.epoch === 'number' && Number.isFinite(info.epoch) ? info.epoch : null;
      } catch {
        return null;
      }
    };
    if (options.bypassCache) return loader();
    return this.cache.getOrLoad('sol:epoch', 60_000, 300_000, loader);
  }

  /**
   * Direct cryptographic on-chain verification of a Solana SPL / Token-2022 mint account.
   * Enforces recognized SPL/Token-2022 ownership, epoch-aware TransferFeeConfig selection,
   * and rejects truncated/epoch-unverified TLV parses from being marked verified.
   * Pass `{ bypassCache: true }` on signing paths to guarantee fresh on-chain custody.
   */
  async inspectMintAccount(
    mint: string,
    options: { bypassCache?: boolean } = {}
  ): Promise<SolanaMintOnChainState> {
    const loader = async (): Promise<SolanaMintOnChainState> => {
      try {
        const result = await this.rpcCall<AccountInfoResult>('getAccountInfo', [
          mint,
          { encoding: 'base64', commitment: 'confirmed' },
        ]);

        const slot = result.context?.slot ?? null;
        const value = result.value;
        if (!value) {
          return buildUnverifiedMintState({
            slot,
            rpcEndpointLabel: this.rpcLabel,
            error: 'Mint account not found on Solana Mainnet.',
          });
        }

        const programId = value.owner ?? null;
        const tokenStandard = classifyTokenStandard(programId);

        // Enforce recognized SPL Token or Token-2022 owner strictly
        if (tokenStandard === 'unknown') {
          return buildUnverifiedMintState({
            slot,
            rpcEndpointLabel: this.rpcLabel,
            programId,
            tokenStandard,
            error: `Unrecognized account owner (${programId ?? 'null'}); not a SPL Token or Token-2022 mint.`,
          });
        }

        if (Array.isArray(value.data) && typeof value.data[0] === 'string') {
          const currentEpoch =
            tokenStandard === 'token-2022'
              ? await this.getCurrentEpoch({ bypassCache: options.bypassCache })
              : null;
          const rawBytes = new Uint8Array(Buffer.from(value.data[0], 'base64'));
          const decoded = parseRawSplMintAccount(rawBytes, {
            ownerProgramId: programId,
            currentEpoch,
          });
          if (decoded) {
            const ext = decoded.token2022Extensions;
            const isComplete =
              ext.tlvVerified !== false &&
              !ext.tlvTruncated &&
              ext.transferFeeStatus !== 'UNAVAILABLE';
            const state: SolanaMintOnChainState = {
              verified: isComplete,
              slot,
              rpcEndpointLabel: this.rpcLabel,
              programId,
              tokenStandard,
              decimals: decoded.decimals,
              supplyRaw: decoded.supplyRaw,
              isInitialized: decoded.isInitialized,
              mintAuthority: decoded.mintAuthority,
              freezeAuthority: decoded.freezeAuthority,
              token2022Extensions: ext,
              error: isComplete
                ? null
                : ext.transferFeeStatus === 'UNAVAILABLE'
                  ? 'Cluster epoch unavailable; active Token-2022 TransferFee schedule unverified.'
                  : 'Truncated or malformed Token-2022 TLV extension buffer.',
            };
            if (isComplete) {
              this.mintStateCache.set(mint, state);
            }
            return state;
          }
        }

        // Fail-closed on signing paths (`bypassCache: true`): NEVER fall back to jsonParsed!
        // Require raw binary SPL/Token-2022 account bytes + live cluster epoch decoding.
        if (options.bypassCache) {
          return buildUnverifiedMintState({
            slot,
            rpcEndpointLabel: this.rpcLabel,
            programId,
            tokenStandard,
            error:
              'Signing custody requires raw binary SPL/Token-2022 mint bytes + live cluster epoch (jsonParsed fallback disabled).',
          });
        }

        const info = !Array.isArray(value.data) ? value.data?.parsed?.info : undefined;
        if (!info) {
          return buildUnverifiedMintState({
            slot,
            rpcEndpointLabel: this.rpcLabel,
            programId,
            tokenStandard,
            error: 'Account exists on Solana but is not a valid SPL / Token-2022 mint.',
          });
        }

        const parsedState: SolanaMintOnChainState = {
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
        this.mintStateCache.set(mint, parsedState);
        return parsedState;
      } catch (err) {
        if (!options.bypassCache) {
          const cached = this.mintStateCache.get(mint);
          if (cached) return cached;
        }
        return buildUnverifiedMintState({
          slot: null,
          rpcEndpointLabel: this.rpcLabel,
          error: err instanceof Error ? err.message : 'Solana RPC request failed',
        });
      }
    };

    if (options.bypassCache) return loader();
    return this.cache.getOrLoad(`sol:mint:${mint}`, 45_000, 300_000, loader);
  }

  /**
   * Fetches native SOL balance plus all non-zero SPL Token & Token-2022 holdings
   * for any Solana wallet directly from Solana Mainnet-Beta RPC.
   */
  async getWalletTokenHoldings(ownerAddress: string): Promise<{
    slot: number | null;
    nativeSolBalance: number;
    rawTokenAccountCount: number;
    holdings: WalletTokenBalance[];
  }> {
    return this.cache.getOrLoad(`sol:wallet:${ownerAddress}`, 20_000, 90_000, async () => {
      interface BalanceRes {
        context?: { slot?: number };
        value?: number;
      }

      // Propagate RPC program-query failures honestly (NEVER swallow into empty arrays!)
      const [balRes, splRes, t22Res] = await Promise.all([
        this.rpcCall<BalanceRes>('getBalance', [ownerAddress, { commitment: 'confirmed' }]),
        this.rpcCall<TokenAccountsRpcResult>('getTokenAccountsByOwner', [
          ownerAddress,
          { programId: SPL_TOKEN_PROGRAM_ID },
          { encoding: 'jsonParsed', commitment: 'confirmed' },
        ]),
        this.rpcCall<TokenAccountsRpcResult>('getTokenAccountsByOwner', [
          ownerAddress,
          { programId: TOKEN_2022_PROGRAM_ID },
          { encoding: 'jsonParsed', commitment: 'confirmed' },
        ]),
      ]);

      const slot = balRes.context?.slot ?? splRes.context?.slot ?? t22Res.context?.slot ?? null;
      const nativeSolBalance = (balRes.value ?? 0) / 1_000_000_000;
      const rawTokenAccountCount = (splRes.value?.length ?? 0) + (t22Res.value?.length ?? 0);
      const holdings = aggregateWalletHoldings(splRes, t22Res);

      return { slot, nativeSolBalance, rawTokenAccountCount, holdings };
    });
  }
}
