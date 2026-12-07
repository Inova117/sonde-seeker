# SONDE — Live Solana Mainnet Long-Tail Forensic Study

> **Data by CoinGecko API** · Direct Solana Mainnet-Beta JSON-RPC · Jupiter Swap v1
> **Captured Live:** `2026-12-05T04:24:40.251Z` · **Solana Slot:** `#477,638,713` · **SOL/USD:** `$56.89`
> **Reproduce anytime:** `pnpm build && pnpm scan:mainnet`

Every number in this table was measured live by SONDE’s 3-layer engine (`@sonde/core` + `@sonde/api`) with **zero fabricated metrics**.

## 1. Live Multi-Token Microstructure & Round-Trip Exit Table

| Category | Symbol | Mint | Survival MRI | 1 SOL RT Loss | Max Safe (≤2%) | WBI (Trades) | Standard / Custody | Liquidity | Guardrail (1 SOL) | SHA-256 Receipt |
|---|---|---|---:|---:|---:|---:|---|---:|---|---|
| Trending Long-Tail | **QI** | `8TiMkg…iXaQ` | **78/100** `CLEAR` | -0.49% | 8.272 SOL | — | token-2022 (Revoked) | $159.9K | `ALLOW` | `8b64311f79b7…` |
| Trending Long-Tail | **BB84** | `BB843o…ZqHq` | **67/100** `CAUTION` | -4.90% | 0.115 SOL | 15/100 (300t, 51% uniq) | spl-token (Revoked) | $29.5K | `ALLOW` | `7bd67c1c804c…` |
| Trending Long-Tail | **Jesus** | `4nudep…pump` | **84/100** `CLEAR` | -2.25% | 0.321 SOL | 16/100 (300t, 54% uniq) | token-2022 (Revoked) | $82.1K | `ALLOW` | `f6f8edb688dd…` |
| Trending Long-Tail | **Pois** | `CM65K3…pump` | **80/100** `CLEAR` | -0.70% | 12.136 SOL | — | spl-token (Revoked) | $271.4K | `ALLOW` | `5949b139b46d…` |
| Trending Long-Tail | **FIONA** | `B34nXK…pump` | **82/100** `CLEAR` | -2.27% | 0.419 SOL | 13/100 (300t, 49% uniq) | token-2022 (Revoked) | $100.5K | `ALLOW` | `e3466c99e8dc…` |
| Trending Long-Tail | **ZEC** | `A7bdiY…QXaS` | **79/100** `CLEAR` | -0.07% | 25 SOL | 35/100 (300t, 13% uniq) | spl-token (MINT-ACT) | $5.26M | `WARN` | `a3db75d028f8…` |
| Fresh Launch | **ICU** | `FQjDtb…pump` | **10/100** `CRITICAL` | BLOCKED / N/A | — | 79/100 (263t, 5% uniq) | token-2022 (Revoked) | $22 | `BLOCK` | `13fac19b3924…` |
| Fresh Launch | **lptp** | `HP9cTp…pump` | **10/100** `CRITICAL` | BLOCKED / N/A | — | 61/100 (29t, 10% uniq) | token-2022 (Revoked) | $3.6K | `BLOCK` | `06222d4e1921…` |
| Fresh Launch | **NCT** | `BnugEK…pump` | **54/100** `CAUTION` | -6.26% | 0.144 SOL | — | token-2022 (Revoked) | $2.1K | `WARN` | `6edc6dbf3250…` |
| Benchmark | **JUP** | `JUPyiw…DvCN` | **81/100** `CLEAR` | -0.08% | 25 SOL | — | spl-token (Revoked) | $1.78M | `ALLOW` | `ee7a8cf5a7af…` |
| Benchmark | **Bonk** | `DezXAZ…B263` | **90/100** `CLEAR` | -0.07% | 25 SOL | 18/100 (300t, 41% uniq) | spl-token (Revoked) | $407.3K | `ALLOW` | `fd37fc94fc2f…` |
| Benchmark | **PYTH** | `HZ1Jov…BCt3` | **86/100** `CLEAR` | -0.15% | 25 SOL | 42/100 (300t, 8% uniq) | spl-token (Revoked) | $304.7K | `ALLOW` | `5a25101da409…` |

## 2. Key Empirical Takeaways (Measured Live)

- **Tokens Scanned Live:** 12 Solana mainnet mints (Trending long-tail + Fresh pool launches + Benchmarks).
- **Elevated Risk Detected (`Score < 75`):** **4 of 12** tokens flagged `CAUTION`, `HAZARD`, or `CRITICAL`.
- **Steep Round-Trip Friction (`1 SOL RT Loss >= 3%`):** **2** tokens would immediately lose $\ge 3\%$ on a mere 1 SOL (~$57) round-trip entry & exit.
- **Token-2022 Mints Inspected On-Chain:** **6** decoded directly via Solana Mainnet RPC `getAccountInfo(encoding: "base64")` raw binary SPL/Token-2022 TLV + live cluster `getEpochInfo`.
- **API Pre-Trade Guardrail Verdicts (`WARN / BLOCK` at 1 SOL):** **4 of 12** evaluated mints returned automated `WARN` or `BLOCK` policy verdicts via `POST /api/guardrail/evaluate` (note: preflight policy evaluation verdicts, not live signed wallet interventions).

## 3. Live Wallet Portfolio Real-Exit MRI Sample

- **Inspected Mainnet Wallet:** `86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY`
- **Native SOL:** `1694.5154 SOL` ($96.3K)
- **Total Paper Value USD:** **$99,783.07**
- **Real Liquid Exit Value USD (Live Jupiter Full-Balance Quotes):** **$99,783.31**
- **Hidden Exit Haircut:** `-0.00%` (`-$0`)
- **Portfolio Health Score:** **94/100** (8 SPL/Token-2022 holdings inspected, 0 toxic, 1 hazard)

---

*Data by CoinGecko API · Direct Solana Mainnet-Beta RPC · Jupiter Swap v1 · Generated reproducibly by `scripts/scan-mainnet.mjs`.*
