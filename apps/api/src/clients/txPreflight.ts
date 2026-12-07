import { SOL_MINT, type OnChainPreflightResult } from '@sonde/core';
import type { SwrCache } from '../cache.js';
import type { AppConfig } from '../config.js';
import type { JupiterClient, JupiterQuoteResponse } from './jupiter.js';
import type { SolanaRpcClient } from './solanaRpc.js';

const COMPUTE_BUDGET_PROGRAM_ID = 'ComputeBudget111111111111111111111111111111';
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP = new Map<string, number>(
  Array.from(BASE58_ALPHABET).map((ch, idx) => [ch, idx])
);

function decodeBase58Fixed32(address: string): Uint8Array | null {
  let zeros = 0;
  while (zeros < address.length && address[zeros] === '1') zeros += 1;

  const bytes: number[] = [0];
  for (let i = zeros; i < address.length; i++) {
    const val = BASE58_MAP.get(address[i]!);
    if (val === undefined) return null;
    let carry = val;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j]! * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  const out = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[zeros + i] = bytes[bytes.length - 1 - i]!;
  }
  if (out.length === 32) return out;
  if (out.length > 32 && out.subarray(0, out.length - 32).every((b) => b === 0)) {
    return out.subarray(out.length - 32);
  }
  if (out.length < 32) {
    const padded = new Uint8Array(32);
    padded.set(out, 32 - out.length);
    return padded;
  }
  return null;
}

/**
 * Builds a minimal valid Solana Legacy wire transaction (zeroed signature,
 * `sigVerify: false, replaceRecentBlockhash: true`) invoking ComputeBudgetProgram
 * SetComputeUnitLimit(200_000) while loading the target mint account on the validator.
 */
export function buildMintAccountPreflightTxBase64(payer: string, mint: string): string | null {
  const payerBytes = decodeBase58Fixed32(payer);
  const mintBytes = decodeBase58Fixed32(mint);
  const cbBytes = decodeBase58Fixed32(COMPUTE_BUDGET_PROGRAM_ID);
  if (!payerBytes || !mintBytes || !cbBytes) return null;

  // Compact-u16 = 1 sig (64 zero bytes)
  // Header: [numRequiredSignatures=1, numReadonlySignedAccounts=0, numReadonlyUnsignedAccounts=2]
  // AccountKeys (3): [0=payer (signer writable), 1=mint (readonly), 2=ComputeBudget (readonly)]
  // RecentBlockhash: 32 zero bytes (replaced by RPC replaceRecentBlockhash: true)
  // Instructions (1): programIdIndex=2, accounts=[1], data=[2, 0x40, 0x0d, 0x03, 0x00] (SetComputeUnitLimit=200000)
  const parts: Uint8Array[] = [
    new Uint8Array([1]), // 1 signature
    new Uint8Array(64), // unsigned placeholder signature
    new Uint8Array([1, 0, 2]), // message header
    new Uint8Array([3]), // 3 account keys
    payerBytes,
    mintBytes,
    cbBytes,
    new Uint8Array(32), // recent blockhash placeholder
    new Uint8Array([1]), // 1 instruction
    new Uint8Array([2, 1, 1, 5, 2, 0x40, 0x0d, 0x03, 0x00]),
  ];

  const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
  const wire = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of parts) {
    wire.set(part, offset);
    offset += part.length;
  }
  return Buffer.from(wire).toString('base64');
}

function formatSimulationError(err: unknown): string | null {
  if (err === null || err === undefined) return null;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return 'Unknown Solana BPF execution error';
  }
}

function curateLogsSample(logs: string[] | null | undefined): string[] {
  if (!Array.isArray(logs) || logs.length === 0) return [];
  const important = logs.filter(
    (line) =>
      line.includes('invoke [1]') ||
      line.includes('failed') ||
      line.includes('Error') ||
      line.includes('custom program error') ||
      line.includes('TransferHook') ||
      line.includes('consumed') ||
      line.includes('success')
  );
  const picked = important.length > 0 ? important : logs;
  return picked.slice(0, 10);
}

/**
 * Layer-3 Real On-Chain Execution Preflight (`simulateTransaction` on Solana Mainnet RPC).
 * Dry-runs a live unsigned Jupiter swap VersionedTransaction (or minimal mint-account
 * preflight transaction when no swap route exists) with `sigVerify: false, replaceRecentBlockhash: true`.
 */
export class TxPreflightClient {
  private readonly preflightPayer: string;

  constructor(
    config: AppConfig,
    private readonly solanaRpc: SolanaRpcClient,
    private readonly jupiter: JupiterClient,
    private readonly cache: SwrCache
  ) {
    this.preflightPayer = config.preflightPayer;
  }

  async simulateTokenPreflight(params: {
    mint: string;
    buyQuote?: JupiterQuoteResponse | null;
  }): Promise<OnChainPreflightResult> {
    const cacheKey = `sol:preflight:${params.mint}`;
    return this.cache.getOrLoad(cacheKey, 30_000, 120_000, async () => {
      const t0 = performance.now();

      // Mode A: Real Jupiter Swap VersionedTransaction simulation against Solana Mainnet BPF runtime
      if (params.mint !== SOL_MINT) {
        try {
          const quote =
            params.buyQuote ??
            (await this.jupiter.getQuote({
              inputMint: SOL_MINT,
              outputMint: params.mint,
              amountRaw: '10000000', // 0.01 SOL realistic dry-run size
              slippageBps: 200,
            }));

          const built = await this.jupiter.buildUnsignedSwapFromQuote(quote, this.preflightPayer);
          const sim = await this.solanaRpc.simulateTransactionBase64(built.swapTransaction);
          const rawErr = formatSimulationError(sim.err);

          // Distinguish full executable Jupiter swap simulation explicitly
          return {
            executed: true,
            isFullSwapSimulation: true,
            simulationScope: 'executable_jupiter_swap',
            rpcSlot: sim.slot,
            unitsConsumed: sim.unitsConsumed,
            programError: rawErr,
            logsSample: curateLogsSample(sim.logs),
            mode: 'jupiter_swap_simulation',
            durationMs: Math.round(performance.now() - t0),
          };
        } catch {
          // Fall through cleanly to Mode B (direct mint account RPC load probe — NOT a swap simulation)
        }
      }

      // Mode B: Direct Solana Mainnet RPC simulateTransaction loading the target Mint account ONLY
      const fallbackTx = buildMintAccountPreflightTxBase64(this.preflightPayer, params.mint);
      if (fallbackTx) {
        try {
          const sim = await this.solanaRpc.simulateTransactionBase64(fallbackTx);
          return {
            executed: true,
            isFullSwapSimulation: false,
            simulationScope: 'account_load_probe_only',
            rpcSlot: sim.slot,
            unitsConsumed: sim.unitsConsumed,
            programError: formatSimulationError(sim.err),
            logsSample: curateLogsSample(sim.logs),
            mode: 'rpc_mint_preflight',
            durationMs: Math.round(performance.now() - t0),
          };
        } catch {
          return {
            executed: false,
            isFullSwapSimulation: false,
            simulationScope: 'unavailable',
            rpcSlot: null,
            unitsConsumed: null,
            programError: null,
            logsSample: [],
            mode: 'rpc_unavailable',
            durationMs: Math.round(performance.now() - t0),
          };
        }
      }

      return {
        executed: false,
        isFullSwapSimulation: false,
        simulationScope: 'unavailable',
        rpcSlot: null,
        unitsConsumed: null,
        programError: null,
        logsSample: [],
        mode: 'skipped_no_route',
        durationMs: Math.round(performance.now() - t0),
      };
    });
  }
}
