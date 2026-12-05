import {
  SOL_MINT,
  aggregateWalletPortfolioMri,
  classifyWalletPositionRisk,
  type WalletPortfolioMriReport,
  type WalletPositionMri,
} from '@sonde/core';
import type { AppConfig } from '../config.js';
import type { CoinGeckoClient } from '../clients/coingecko.js';
import type { SolanaRpcClient } from '../clients/solanaRpc.js';
import type { JupiterClient } from '../clients/jupiter.js';

const LAMPORTS_PER_SOL = 1_000_000_000;

/**
 * Computes a real-time Wallet Portfolio MRI ("Real Liquid Exit Value"):
 * 1. Fetches native SOL + all SPL & Token-2022 balances from Solana Mainnet RPC
 * 2. Batch-prices holdings via CoinGecko API (`/tokens/multi` / v3 contract price)
 * 3. Inspects top holdings on-chain (Token-2022 extensions, mint/freeze authorities)
 * 4. Simulates exact-balance exit (`userBalance -> SOL`) via Jupiter Swap v1
 * 5. Reports Paper Value vs Real Liquid Exit Value, Exit Haircut %, and Toxic Holdings
 */
export class WalletMriService {
  constructor(
    private readonly config: AppConfig,
    private readonly coingecko: CoinGeckoClient,
    private readonly solanaRpc: SolanaRpcClient,
    private readonly jupiter: JupiterClient
  ) {}

  async analyzeWallet(address: string, maxPositions = 8): Promise<WalletPortfolioMriReport> {
    const [solPriceUsd, walletData] = await Promise.all([
      this.coingecko.getSolPriceUsd(),
      this.solanaRpc.getWalletTokenHoldings(address),
    ]);

    // Filter out NFT-like zero-decimal 1-unit holdings from fungible exit analysis while counting all SPL accounts
    const fungibleHoldings = walletData.holdings.filter((h) => !(h.decimals === 0 && h.uiAmount === 1));
    const mintsToPrice = fungibleHoldings.slice(0, 30).map((h) => h.mint);
    const cgMetaMap = await this.coingecko.getBatchTokensMetadata(mintsToPrice);

    // Rank holdings by paper USD value (putting priced tokens first, then largest raw UI balance)
    const ranked = fungibleHoldings
      .map((h) => {
        const meta = cgMetaMap.get(h.mint);
        const priceUsd = h.mint === SOL_MINT ? solPriceUsd : (meta?.priceUsd ?? null);
        const paperValueUsd = priceUsd !== null ? h.uiAmount * priceUsd : 0;
        return { holding: h, meta, priceUsd, paperValueUsd };
      })
      .sort((a, b) => {
        if (b.paperValueUsd !== a.paperValueUsd) return b.paperValueUsd - a.paperValueUsd;
        return b.holding.uiAmount - a.holding.uiAmount;
      })
      .slice(0, maxPositions);

    // Inspect each selected holding in parallel (direct RPC mint check + exact-balance Jupiter exit quote)
    const positions: WalletPositionMri[] = await Promise.all(
      ranked.map(async ({ holding, meta, priceUsd, paperValueUsd }) => {
        const [mintState, exitQuote] = await Promise.all([
          this.solanaRpc.inspectMintAccount(holding.mint),
          holding.mint === SOL_MINT
            ? Promise.resolve({
                outLamports: Math.round(holding.uiAmount * LAMPORTS_PER_SOL),
              })
            : this.jupiter
                .getQuote({
                  inputMint: holding.mint,
                  outputMint: SOL_MINT,
                  amountRaw: holding.amountRaw,
                  slippageBps: 300,
                })
                .then((q) => ({ outLamports: Number(q.outAmount) }))
                .catch(() => null),
        ]);

        const sellable =
          !mintState.token2022Extensions.isNonTransferable &&
          exitQuote !== null &&
          Number.isFinite(exitQuote.outLamports) &&
          exitQuote.outLamports > 0;

        const exitSolReturned =
          sellable && exitQuote
            ? Number((exitQuote.outLamports / LAMPORTS_PER_SOL).toFixed(6))
            : null;
        const realExitValueUsd =
          exitSolReturned !== null ? Number((exitSolReturned * solPriceUsd).toFixed(2)) : null;

        // If CoinGecko had no spot price yet but Jupiter returned an exit quote, use real exit as implied paper
        const effectivePaperUsd =
          paperValueUsd > 0
            ? Number(paperValueUsd.toFixed(2))
            : realExitValueUsd !== null
              ? realExitValueUsd
              : 0;

        const effectivePriceUsd =
          priceUsd !== null
            ? priceUsd
            : effectivePaperUsd > 0 && holding.uiAmount > 0
              ? effectivePaperUsd / holding.uiAmount
              : null;

        const mintAuthorityActive = mintState.verified ? mintState.mintAuthority !== null : null;
        const freezeAuthorityActive = mintState.verified ? mintState.freezeAuthority !== null : null;
        const ext = mintState.token2022Extensions;

        const { exitHaircutPct, riskLevel, riskReasons } = classifyWalletPositionRisk({
          paperValueUsd: effectivePaperUsd,
          realExitValueUsd,
          sellable,
          mintAuthorityActive,
          freezeAuthorityActive,
          hasPermanentDelegate: ext.hasPermanentDelegate,
          isNonTransferable: ext.isNonTransferable,
          transferFeeBps: ext.transferFeeBps,
        });

        return {
          mint: holding.mint,
          symbol:
            holding.mint === SOL_MINT
              ? 'wSOL'
              : (meta?.symbol ?? `${holding.mint.slice(0, 4).toUpperCase()}`),
          name:
            holding.mint === SOL_MINT
              ? 'Wrapped SOL'
              : (meta?.name ?? `Token ${holding.mint.slice(0, 6)}…`),
          imageUrl: meta?.imageUrl ?? null,
          tokenStandard: holding.tokenStandard,
          uiAmount: Number(holding.uiAmount.toFixed(6)),
          priceUsd: effectivePriceUsd,
          paperValueUsd: effectivePaperUsd,
          realExitValueUsd,
          exitSolReturned,
          exitHaircutPct,
          sellable,
          mintAuthorityActive,
          freezeAuthorityActive,
          hasPermanentDelegate: ext.hasPermanentDelegate,
          isNonTransferable: ext.isNonTransferable,
          transferFeeBps: ext.transferFeeBps,
          riskLevel,
          riskReasons,
        };
      })
    );

    return aggregateWalletPortfolioMri({
      address,
      generatedAt: new Date().toISOString(),
      dataTier: this.config.coingeckoTier,
      solanaSlot: walletData.slot,
      solPriceUsd,
      nativeSolBalance: walletData.nativeSolBalance,
      totalSplAccountCount: walletData.holdings.length,
      positions,
    });
  }
}
