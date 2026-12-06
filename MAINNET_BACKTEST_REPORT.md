# SONDE — Solana Mainnet Empirical Backtest & Calibration Report

> **Generated:** 2026-12-06T10:59:04.715Z  
> **Solana Mainnet Slot Range:** `#478,155,429` – `#478,156,627`  
> **Sample Size:** **50 real Solana Mainnet mints** (16 Group A Blue-Chips vs 34 Group B Long-Tail / Token-2022 / High-Risk)  
> **Data Attribution:** **Data by CoinGecko API** + Direct Solana Mainnet-Beta RPC (Binary TLV + `simulateTransaction`) + Live Jupiter Swap v1

---

## 1. Executive Calibration Summary

| Metric | Group A (Blue-Chip / Healthy) | Group B (Long-Tail / Token-2022 / Risk) | Separation / Signal |
|---|---:|---:|---:|
| Sample Size (Mints) | **16** | **34** | Total **50** |
| Median Survival Score | **88 / 100** | **48 / 100** | **+40.0 pts** |
| Mean Survival Score | 86.7 / 100 | 37 / 100 | +49.7 pts |
| Score IQR (P25 – P75) | 85 – 91 | 10 – 51 | Non-overlapping core |
| Median 1 SOL Exit Haircut | -0.06% | -8.49% | Real Jupiter dual-leg |
| Median 10 SOL Exit Haircut | -0.14% | -40.93% | Cliff convexity |
| Verdicts (CLEAR / CAUTION / HAZARD / CRITICAL) | 15 / 1 / 0 / 0 | 1 / 6 / 13 / 14 | — |

### Classification & Layer-3 Forensics Telemetry
- **Risk Flagging Threshold (`Survival Score < 70`):** Precision **97%** · Recall **94.1%** · F1 **95.5%** (TP=32, FP=1, TN=15, FN=2)
- **Binary Token-2022 TLV Decoding:** **50/50** accounts cryptographically parsed from raw base64 Mainnet bytes; **32** Token-2022 mints detected
- **Live `simulateTransaction` On-Chain Preflight:** **50/50** real Mainnet BPF dry-runs executed (Median CU: **84,334 CU**; Reverts caught: **1**)
- **No-Exit / Unsellable Traps Flagged:** **12** mints
- **Elevated Wash-Bot Activity (`WBI >= 45`):** **10** mints

---

## 2. Honest Edge-Case & False-Positive Analysis

Institutional risk engines must document where strict custody/microstructure rules trigger alerts on legitimate assets or miss benign-looking long-tail pools:

- **HNT** (`hntyVP6Y…`, A_bluechip, Score **64/100 CAUTION**): Blue-chip scored below 70 due to active mint authority (regulated fiat/LST issuer); CoinGecko public tier pool lookup throttled. Demonstrates SONDE's zero-whitelist custody strictness (centralized stablecoins/LSTs retain issuer control).
- **黄仁勋** (`4phN36oD…`, B_longtail_risk, Score **72/100 CAUTION**): Long-tail pool passed with 72/100 because direct RPC verified revoked authorities, deep liquidity ($20,366), and tight 1 SOL exit (-1.72%).
- **英伟达** (`Gc6JLTQR…`, B_longtail_risk, Score **77/100 CLEAR**): Long-tail pool passed with 77/100 because direct RPC verified revoked authorities, deep liquidity ($25,526), and tight 1 SOL exit (-1.47%).

---

## 3. Full Per-Mint Empirical Dataset (Real Solana Mainnet Measurements)

| # | Group | Symbol | Standard | Score | Verdict | 1 SOL RT | 10 SOL RT | Liq (USD) | WBI | Preflight CU | Key Extensions / Findings |
|---:|---|---|---|---:|---|---:|---:|---:|---:|---:|---|
| 1 | A | **SOL** | spl-token | **92** | CLEAR | -0.00% | -0.00% | $13.96M | 0 | 150 | Sparse Recent Trade Tape |
| 2 | A | **USDC** | spl-token | **85** | CLEAR | -0.00% | -0.00% | $0 | 0 | 48,779 | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 3 | A | **USDT** | spl-token | **85** | CLEAR | -0.02% | -0.01% | $0 | 0 | 153,952 | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 4 | A | **JUP** | spl-token | **91** | CLEAR | -0.10% | -0.14% | $0 | 0 | 34,221 | Sparse Recent Trade Tape |
| 5 | A | **BONK** | spl-token | **91** | CLEAR | -0.02% | -0.14% | $0 | 0 | 73,638 | Sparse Recent Trade Tape |
| 6 | A | **WIF** | spl-token | **90** | CLEAR | -0.18% | -0.57% | $0 | 0 | 51,140 | Sparse Recent Trade Tape |
| 7 | A | **PYTH** | spl-token | **90** | CLEAR | -0.15% | -0.42% | $0 | 0 | 150 | Sparse Recent Trade Tape |
| 8 | A | **JTO** | spl-token | **90** | CLEAR | -0.50% | -0.84% | $0 | 0 | 150 | Sparse Recent Trade Tape |
| 9 | A | **RAY** | spl-token | **91** | CLEAR | -0.10% | -0.14% | $0 | 0 | 150 | Sparse Recent Trade Tape |
| 10 | A | **ORCA** | spl-token | **85** | CLEAR | -0.22% | -0.41% | $0 | 0 | 150 | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 11 | A | **mSOL** | spl-token | **86** | CLEAR | -0.01% | -0.02% | $0 | 0 | 163,266 | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 12 | A | **JitoSOL** | spl-token | **86** | CLEAR | -0.01% | -0.01% | $0 | 0 | 131,749 | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 13 | A | **bSOL** | spl-token | **86** | CLEAR | -0.02% | -0.02% | $0 | 0 | 142,509 | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 14 | A | **RENDER** | spl-token | **84** | CLEAR | -0.51% | -0.62% | $0 | 0 | 66,167 | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 15 | A | **HNT** | spl-token | **64** | CAUTION | -0.63% | -1.76% | $0 | 0 | 38,196 | Mint Authority Not Revoked; Fragile Sub-$20k Liquidity Pool |
| 16 | A | **KMNO** | spl-token | **91** | CLEAR | -0.03% | -0.09% | $0 | 0 | 150 | Sparse Recent Trade Tape |
| 17 | B | **PYUSD** | token-2022 | **15** | CRITICAL | -0.01% | -0.01% | $0 | 0 | 150 | mintCloseAuthority; permanentDelegate; Token-2022 Permanent Delegate Active |
| 18 | B | **BERN** | token-2022 | **46** | HAZARD | -10.06% | -10.80% | $0 | 0 | 150 | transferFeeConfig; Steep Liquidity Cliff on Exit; Fragile Sub-$20k Liquidity Pool |
| 19 | B | **FLUXB** | token-2022 | **46** | HAZARD | -10.61% | -11.09% | $0 | 0 | 150 | transferFeeConfig; Steep Liquidity Cliff on Exit; Fragile Sub-$20k Liquidity Pool |
| 20 | B | **MEAN** | spl-token | **10** | CRITICAL | BLOCKED | BLOCKED | $0 | 0 | 150 | Unsellable / Honeypot Execution Trap; Fragile Sub-$20k Liquidity Pool |
| 21 | B | **MELANIA** | spl-token | **60** | CAUTION | -9.25% | -20.26% | $6.35M | 30 | 150 | Steep Liquidity Cliff on Exit; Extreme Top-10 Holder Concentration |
| 22 | B | **黄仁勋** | token-2022 | **72** | CAUTION | -1.72% | -10.76% | $20.4K | 43 | 86,654 | metadataPointer; tokenMetadata; Ultra-Fresh Pool Launch (<6h) |
| 23 | B | **クマ** | token-2022 | **48** | HAZARD | -14.43% | -86.00% | $22.2K | 0 | 65,138 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 24 | B | **WOLF** | token-2022 | **51** | HAZARD | -8.43% | -40.93% | $1.4K | 0 | 87,203 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 25 | B | **Samsung** | token-2022 | **51** | HAZARD | -8.44% | -40.98% | $1.3K | 0 | 91,677 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 26 | B | **Rax** | token-2022 | **51** | HAZARD | -8.49% | -41.19% | $1.3K | 50 | 87,149 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 27 | B | **Tweet** | token-2022 | **52** | CAUTION | -8.49% | -41.19% | $1.3K | 47 | 81,201 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 28 | B | **NOSHOW** | token-2022 | **51** | HAZARD | -8.46% | -41.05% | $1.5K | 0 | 88,650 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 29 | B | **OG CLAIMED** | token-2022 | **51** | HAZARD | -8.49% | -41.19% | $1.3K | 0 | 88,727 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 30 | B | **英伟达** | token-2022 | **77** | CLEAR | -1.47% | -8.66% | $25.5K | 39 | 86,758 | metadataPointer; tokenMetadata; Ultra-Fresh Pool Launch (<6h) |
| 31 | B | **XMASV** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $282 | 0 | 85,188 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 32 | B | **BTC** | token-2022 | **48** | HAZARD | -8.18% | -39.85% | $1.4K | 63 | 88,677 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 33 | B | **$Rugproof** | token-2022 | **51** | HAZARD | -8.40% | -40.82% | $1.4K | 0 | 88,729 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 34 | B | **DUHGAMES** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $775 | 79 | 81,895 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 35 | B | **MEMESTONK** | token-2022 | **61** | CAUTION | -4.88% | -33.09% | $6.9K | 36 | 43,844 | metadataPointer; tokenMetadata; Fragile Sub-$20k Liquidity Pool |
| 36 | B | **Gold** | token-2022 | **67** | CAUTION | -2.71% | -18.35% | $10.2K | 0 | 169,595 | metadataPointer; tokenMetadata; Fragile Sub-$20k Liquidity Pool |
| 37 | B | **Tweet** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $12.7K | 36 | 86,408 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 38 | B | **G20SNUB** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $596 | 81 | 88,202 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 39 | B | **HAck coiN** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $1.7K | 0 | 85,044 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 40 | B | **FOMOCAT** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $380 | 82 | 86,675 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 41 | B | **PICOLAS** | token-2022 | **28** | CRITICAL | -14.51% | -59.93% | $603 | 0 | REVERT (184422) | metadataPointer; tokenMetadata; On-Chain Preflight Simulation Reverted |
| 42 | B | **RICK** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $127 | 58 | 81,910 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 43 | B | **DRUMGIRL** | token-2022 | **51** | HAZARD | -8.49% | -41.18% | $1.3K | 0 | 87,332 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 44 | B | **Tweet** | token-2022 | **51** | HAZARD | -8.49% | -41.19% | $1.4K | 0 | 90,227 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 45 | B | **Samsung** | token-2022 | **58** | CAUTION | -7.99% | -39.04% | $1.6K | 24 | 91,700 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 46 | B | **G20SNUB** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $72 | 71 | 81,826 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 47 | B | **$LOAD** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $2.2K | 0 | 85,071 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 48 | B | **yky** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $2.0K | 55 | 80,725 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 49 | B | **PLZ** | token-2022 | **51** | HAZARD | -8.49% | -41.17% | $1.5K | 0 | 90,334 | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 50 | B | **XMASV** | token-2022 | **10** | CRITICAL | BLOCKED | BLOCKED | $2.0K | 52 | 83,623 | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |

---

*Reproduce anytime via `pnpm run benchmark:mainnet`. Raw JSON saved to `data/mainnet-backtest.json`. Data by CoinGecko API.*
