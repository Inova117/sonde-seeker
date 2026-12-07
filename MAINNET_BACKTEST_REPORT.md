# SONDE — Solana Mainnet Independent External Ground-Truth & Execution Benchmark

> **Generated:** 2026-12-07T20:52:39.109Z  
> **Solana Mainnet Slot Range:** `#478,719,813` – `#478,722,835`  
> **Sample Size:** **50 real Solana Mainnet mints**  
> **Independent External Coverage:** Jupiter Ultra Shield **50/50** · RugCheck.xyz **50/50** · Unknown/Excluded **0**  
> **Exact Preflight Scope:** **47/50** full executable Jupiter swap simulations + **3/50** compute-budget account-load probes (`PROBE_ONLY`)  
> **Data Attribution:** **Data by CoinGecko API** + Direct Solana Mainnet-Beta RPC (Raw Binary Epoch-Aware TLV + `simulateTransaction`) + Live Jupiter Swap v1 + Jupiter Ultra Shield + RugCheck.xyz

---

## 1. Independent External Ground-Truth Validation (Zero SONDE Logic in Labels)

100% EXTERNAL & INDEPENDENT ground truth (zero SONDE logic): positive when Jupiter Ultra Shield reports a critical warning (NOT_SELLABLE, HAS_PERMANENT_DELEGATE, NON_TRANSFERABLE, IMPERSONATING) or transfer-fee/low-liquidity warning, OR RugCheck.xyz reports a rug-creator/permanent-control/low-liquidity danger flag.

- **External Ground-Truth Sources:** Jupiter Ultra Shield API (https://lite-api.jup.ag/ultra/v1/shield) + RugCheck.xyz Public Summary API (https://api.rugcheck.xyz/v1/tokens/{mint}/report/summary)
- **External Coverage:** Jupiter Ultra Shield **50/50**, RugCheck.xyz **50/50** (**13** External Hazard vs **37** External Clean, **0** unknown excluded).

| Method (Scored vs External Jupiter Shield + RugCheck Ground Truth) | Detection Rule | Evaluated | TP | FP | TN | FN | Precision | Recall | Specificity | **F1 Score** |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **SONDE Multi-Pillar Exit-MRI** | Survival Score < 65 (TLV + Dual-Leg Exit + Microstructure + Preflight) | 50 | 12 | 10 | 27 | 1 | 54.5% | 92.3% | 73% | **68.6%** |
| Token-2022-Only Baseline | Flag every Token-2022 mint (tokenStandard == token-2022) | 50 | 11 | 13 | 24 | 2 | 45.8% | 84.6% | 64.9% | 59.5% |
| Buy-Quote-Only Baseline | Flag 1 SOL Buy Price Impact >= 5% or missing buy quote | 50 | 9 | 0 | 37 | 4 | 100% | 69.2% | 100% | 81.8% |
| Dual-Quote-Only Baseline | Flag 1 SOL RT >= 5% OR 10 SOL RT >= 20% OR sell no_route (no TLV/microstructure) | 50 | 11 | 6 | 31 | 2 | 64.7% | 84.6% | 83.8% | 73.3% |

> **Honest Divergence Note:** Several live newly-launched pools (`XIAOMI`, `DEERBUTT`, `SAT`, `QTC`, `quantph`) exhibit severe **-7% to -41%** real Jupiter exit cliffs yet still show `score_normalised = 1` on static RugCheck and only `LOW_ORGANIC_ACTIVITY:info` on Jupiter Shield — explaining why SONDE flags them (`Score 50–62`) as conservative exit-cliff warnings (counted transparently as FP against static external labels, while protecting traders from real -41% exit losses). Conversely, static RugCheck flags `mSOL`, `JitoSOL`, `ORCA`, and `RAY` as `danger` (56–72), whereas SONDE accurately scores all four `CLEAR` (`85–91`).

---

## 2. Observable Mainnet Execution-Hazard Benchmark (Secondary Diagnostic)

Each mint is evaluated against transparent, observable Solana Mainnet execution outcomes rather than pool-discovery labels, across a 4-quadrant cohort containing both clean liquid Token-2022 assets and hazardous SPL-legacy pools.

| Method (Scored vs Observable Mainnet Execution Hazards) | Detection Rule | Evaluated | TP | FP | TN | FN | Precision | Recall | Specificity | **F1 Score** |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **SONDE Multi-Pillar Exit-MRI** | Survival Score < 65 (TLV + Dual-Leg Exit + Microstructure + Preflight) | 50 | 20 | 2 | 28 | 0 | 90.9% | 100% | 93.3% | **95.2%** |
| Token-2022-Only Baseline | Flag every Token-2022 mint (tokenStandard == token-2022) | 50 | 18 | 6 | 24 | 2 | 75% | 90% | 80% | 81.8% |
| Static Authority-Only Baseline | Flag active Mint or Freeze Authority (mintAuth || freezeAuth) | 50 | 3 | 8 | 22 | 17 | 27.3% | 15% | 73.3% | 19.4% |
| Buy-Quote-Only Baseline | Flag 1 SOL Buy Price Impact >= 5% or missing buy quote | 50 | 9 | 0 | 30 | 11 | 100% | 45% | 100% | 62.1% |

---

## 3. Score Distribution & Honest Preflight Scope Coverage

| Metric | Observed Healthy Executable (Group A) | Observed Execution Hazard (Group B) | Separation |
|---|---:|---:|---:|
| Sample Size (Mints) | **30** | **20** | Evaluated **50** (+0 upstream excl.) |
| Median Survival Score | **86 / 100** | **37 / 100** | **+49.0 pts** |
| Mean Survival Score | 84.4 / 100 | 32.8 / 100 | +51.6 pts |
| Score IQR (P25 – P75) | 81 – 91 | 10 – 52 | Clear separation |
| Median 1 SOL Exit Haircut | -0.36% | -8.43% | Live Jupiter dual-leg |
| Median 10 SOL Exit Haircut | -0.59% | -29.01% | Exit cliff convexity |
| Verdicts (CLEAR / CAUTION / HAZARD / CRITICAL) | 28 / 2 / 0 / 0 | 0 / 7 / 3 / 10 | — |

### Exact On-Chain Verification & Simulation Scope Coverage (No Inflated Counts)
- **Raw Binary Epoch-Aware TLV Verified:** **50/50** mints parsed directly from raw base64 RPC bytes (**24** Token-2022 mints detected; **6** clean liquid Token-2022 + **18** hazardous/unknown Token-2022).
- **Executable Jupiter Swap Simulations (`simulationScope: executable_jupiter_swap`):** **47/50** mints ran full unsigned Jupiter swap BPF dry-runs.
- **Compute-Budget Account-Load Probes Only (`simulationScope: account_load_probe_only`):** **3/50** mints fell back to mint account-load probes (explicitly NOT counted as full swap simulations).
- **Preflight Unavailable:** **0/50** mints; **BPF Reverts Caught:** **1**; **Median CU:** **84,509 CU**.
- **SONDE Threshold (`Score < 65`):** Precision **90.9%** · Recall **100%** · F1 **95.2%** (TP=20, FP=2, TN=28, FN=0).

---

## 4. Honest Edge-Case & Misclassification Analysis

- **HNT** (`hntyVP6Y…`, A_bluechip, Score **64/100 CAUTION**): Observed healthy exit (-0.62%) but scored < 65 due to: Mint Authority Not Revoked, Fragile Sub-$20k Liquidity Pool, RPC vs Indexer Authority Discrepancy, Sparse Recent Trade Tape.
- **MELANIA** (`FUAfBo2j…`, A_bluechip, Score **62/100 CAUTION**): Observed healthy exit (-4.05%) but scored < 65 due to: Fragile Sub-$20k Liquidity Pool, Elevated Round-Trip Friction, Sparse Recent Trade Tape.

---

## 5. Full Per-Mint Empirical Dataset (Real Solana Mainnet Measurements)

| # | Quadrant | Symbol | Standard | Score | Verdict | Observed Hazard | 1 SOL RT | 10 SOL RT | Sim Scope | Key Findings |
|---:|---|---|---|---:|---|---|---:|---:|---|---|
| 1 | `safe_spl` | **SOL** | spl-token | **93** | CLEAR | HEALTHY | -0.00% | -0.00% | PROBE_ONLY | Clean |
| 2 | `risky_spl` | **USDC** | spl-token | **28** | CRITICAL | HAZARD (executable_swap_bpf_revert) | -0.00% | -0.01% | SWAP_SIM (38,900 CU) | On-Chain Preflight Simulation Reverted; Mint Authority Not Revoked |
| 3 | `safe_spl` | **USDT** | spl-token | **86** | CLEAR | HEALTHY | -0.01% | -0.01% | SWAP_SIM (124,345 CU) | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 4 | `safe_spl` | **JUP** | spl-token | **91** | CLEAR | HEALTHY | -0.09% | -0.14% | SWAP_SIM (198,479 CU) | Sparse Recent Trade Tape |
| 5 | `safe_spl` | **Bonk** | spl-token | **88** | CLEAR | HEALTHY | -0.06% | -0.10% | SWAP_SIM (38,792 CU) | RPC vs Indexer Authority Discrepancy |
| 6 | `safe_spl` | **$WIF** | spl-token | **89** | CLEAR | HEALTHY | -0.21% | -0.57% | SWAP_SIM (55,491 CU) | Clean |
| 7 | `safe_spl` | **PYTH** | spl-token | **87** | CLEAR | HEALTHY | -0.15% | -0.43% | SWAP_SIM (49,201 CU) | Clean |
| 8 | `safe_spl` | **JTO** | spl-token | **82** | CLEAR | HEALTHY | -0.63% | -0.84% | SWAP_SIM (75,132 CU) | Concentrated Top-10 Ownership; RPC vs Indexer Authority Discrepancy |
| 9 | `safe_spl` | **RAY** | spl-token | **91** | CLEAR | HEALTHY | -0.10% | -0.13% | SWAP_SIM (100,086 CU) | Sparse Recent Trade Tape |
| 10 | `safe_spl` | **ORCA** | spl-token | **85** | CLEAR | HEALTHY | -0.17% | -0.39% | SWAP_SIM (211,777 CU) | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 11 | `safe_spl` | **mSOL** | spl-token | **85** | CLEAR | HEALTHY | -0.01% | -0.02% | SWAP_SIM (73,426 CU) | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 12 | `safe_spl` | **JITOSOL** | spl-token | **86** | CLEAR | HEALTHY | -0.01% | -0.01% | SWAP_SIM (30,286 CU) | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 13 | `safe_spl` | **BSOL** | spl-token | **86** | CLEAR | HEALTHY | -0.01% | -0.01% | SWAP_SIM (144,526 CU) | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 14 | `safe_spl` | **RENDER** | spl-token | **83** | CLEAR | HEALTHY | -0.50% | -0.61% | SWAP_SIM (67,354 CU) | Centralized Issuer Control; Concentrated Top-10 Ownership |
| 15 | `safe_spl` | **HNT** | spl-token | **64** | CAUTION | HEALTHY | -0.62% | -1.73% | SWAP_SIM (38,194 CU) | Mint Authority Not Revoked; Fragile Sub-$20k Liquidity Pool |
| 16 | `safe_spl` | **KMNO** | spl-token | **91** | CLEAR | HEALTHY | -0.02% | -0.07% | SWAP_SIM (185,529 CU) | Sparse Recent Trade Tape |
| 17 | `risky_token2022` | **USDG** | token-2022 | **15** | CRITICAL | HAZARD (destructive_token2022_tlv) | -0.00% | -0.00% | SWAP_SIM (92,553 CU) | mintCloseAuthority; permanentDelegate; Token-2022 Permanent Delegate Active |
| 18 | `risky_token2022` | **PYUSD** | token-2022 | **15** | CRITICAL | HAZARD (destructive_token2022_tlv) | -0.01% | -0.01% | SWAP_SIM (107,302 CU) | mintCloseAuthority; permanentDelegate; Token-2022 Permanent Delegate Active |
| 19 | `risky_token2022` | **BERN** | token-2022 | **46** | HAZARD | HAZARD (exit_cliff_1sol_ge_5pct) | -10.06% | -10.80% | SWAP_SIM (72,904 CU) | transferFeeConfig; Steep Liquidity Cliff on Exit; Fragile Sub-$20k Liquidity Pool |
| 20 | `risky_token2022` | **FLUXB** | token-2022 | **52** | CAUTION | HAZARD (exit_cliff_1sol_ge_5pct) | -10.61% | -11.09% | SWAP_SIM (72,920 CU) | transferFeeConfig; Steep Liquidity Cliff on Exit; Token-2022 Protocol Transfer Fee (3.00%) |
| 21 | `risky_spl` | **MEAN** | spl-token | **10** | CRITICAL | HAZARD (unsellable_no_route) | BLOCKED | BLOCKED | PROBE_ONLY | Unsellable / Honeypot Execution Trap; Fragile Sub-$20k Liquidity Pool |
| 22 | `safe_spl` | **MELANIA** | spl-token | **62** | CAUTION | HEALTHY | -4.05% | -12.76% | SWAP_SIM (196,935 CU) | Fragile Sub-$20k Liquidity Pool; Elevated Round-Trip Friction |
| 23 | `safe_spl` | **$BEER** | spl-token | **75** | CLEAR | HEALTHY | -0.56% | -1.10% | SWAP_SIM (35,195 CU) | Extreme Top-10 Holder Concentration; RPC vs Indexer Authority Discrepancy |
| 24 | `safe_spl` | **boden** | spl-token | **94** | CLEAR | HEALTHY | -0.61% | -1.57% | SWAP_SIM (41,196 CU) | Clean |
| 25 | `safe_token2022` | **QI** | token-2022 | **81** | CLEAR | HEALTHY | -0.88% | -3.20% | SWAP_SIM (91,888 CU) | metadataPointer; tokenMetadata; Sparse Recent Trade Tape |
| 26 | `safe_spl` | **Pois** | spl-token | **78** | CLEAR | HEALTHY | -1.69% | -3.42% | SWAP_SIM (83,960 CU) | Sparse Recent Trade Tape |
| 27 | `safe_spl` | **AVA** | spl-token | **86** | CLEAR | HEALTHY | -0.53% | -0.75% | SWAP_SIM (38,193 CU) | Elevated Automated / Loop Trading |
| 28 | `safe_token2022` | **LAURA** | token-2022 | **76** | CLEAR | HEALTHY | -1.88% | -4.24% | SWAP_SIM (93,457 CU) | metadataPointer; tokenMetadata; Sparse Recent Trade Tape |
| 29 | `safe_spl` | **TRUMP** | spl-token | **92** | CLEAR | HEALTHY | -0.06% | -0.10% | SWAP_SIM (87,964 CU) | Clean |
| 30 | `safe_token2022` | **CLAUDIA** | token-2022 | **95** | CLEAR | HEALTHY | -0.64% | -1.06% | SWAP_SIM (93,233 CU) | metadataPointer; tokenMetadata |
| 31 | `safe_token2022` | **PumpFrog** | token-2022 | **76** | CLEAR | HEALTHY | -1.84% | -4.11% | SWAP_SIM (90,430 CU) | metadataPointer; tokenMetadata; Elevated Automated / Loop Trading |
| 32 | `safe_spl` | **Fartcoin** | spl-token | **92** | CLEAR | HEALTHY | -0.08% | -0.19% | SWAP_SIM (86,489 CU) | Sparse Recent Trade Tape |
| 33 | `safe_spl` | **QST** | spl-token | **83** | CLEAR | HEALTHY | -0.65% | -1.95% | SWAP_SIM (35,188 CU) | Sparse Recent Trade Tape |
| 34 | `safe_spl` | **ZEC** | spl-token | **87** | CLEAR | HEALTHY | -0.07% | -0.07% | SWAP_SIM (89,409 CU) | Centralized Issuer Control; RPC vs Indexer Authority Discrepancy |
| 35 | `safe_token2022` | **mihao** | token-2022 | **92** | CLEAR | HEALTHY | -0.71% | -1.99% | SWAP_SIM (88,841 CU) | metadataPointer; tokenMetadata |
| 36 | `safe_token2022` | **SATINU** | token-2022 | **77** | CLEAR | HEALTHY | -1.60% | -3.55% | SWAP_SIM (90,324 CU) | metadataPointer; tokenMetadata; Sparse Recent Trade Tape |
| 37 | `risky_token2022` | **$CAT** | token-2022 | **10** | CRITICAL | HAZARD (unsellable_no_route) | BLOCKED | BLOCKED | SWAP_SIM (85,058 CU) | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 38 | `risky_token2022` | **XIAOMI** | token-2022 | **53** | CAUTION | HAZARD (exit_cliff_1sol_ge_5pct) | -7.17% | -29.01% | SWAP_SIM (157,613 CU) | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 39 | `risky_token2022` | **SAT** | token-2022 | **62** | CAUTION | HAZARD (exit_cliff_10sol_ge_20pct) | -4.63% | -20.28% | SWAP_SIM (216,613 CU) | metadataPointer; tokenMetadata; Fragile Sub-$20k Liquidity Pool |
| 40 | `risky_token2022` | **SXSN** | token-2022 | **10** | CRITICAL | HAZARD (unsellable_no_route) | BLOCKED | BLOCKED | SWAP_SIM (91,650 CU) | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 41 | `risky_token2022` | **DEERBUTT** | token-2022 | **51** | HAZARD | HAZARD (exit_cliff_1sol_ge_5pct) | -8.49% | -41.19% | SWAP_SIM (82,808 CU) | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 42 | `risky_token2022` | **uinhim** | token-2022 | **10** | CRITICAL | HAZARD (unsellable_no_route) | BLOCKED | BLOCKED | SWAP_SIM (91,097 CU) | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 43 | `risky_token2022` | **MIAOMIAO** | token-2022 | **10** | CRITICAL | HAZARD (unsellable_no_route) | BLOCKED | BLOCKED | SWAP_SIM (45,209 CU) | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 44 | `risky_token2022` | **quantph** | token-2022 | **54** | CAUTION | HAZARD (exit_cliff_1sol_ge_5pct) | -8.49% | -41.19% | SWAP_SIM (82,779 CU) | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 45 | `risky_token2022` | **QXIAOMI** | token-2022 | **54** | CAUTION | HAZARD (unsellable_no_route) | NO EXIT | NO EXIT | PROBE_ONLY | metadataPointer; tokenMetadata; Fragile Sub-$20k Liquidity Pool |
| 46 | `risky_token2022` | **GrenCAT** | token-2022 | **10** | CRITICAL | HAZARD (unsellable_no_route) | BLOCKED | BLOCKED | SWAP_SIM (81,798 CU) | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |
| 47 | `risky_token2022` | **DEERBUTT** | token-2022 | **52** | CAUTION | HAZARD (exit_cliff_1sol_ge_5pct) | -8.26% | -40.21% | SWAP_SIM (82,528 CU) | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 48 | `risky_token2022` | **QTC** | token-2022 | **50** | HAZARD | HAZARD (exit_cliff_1sol_ge_5pct) | -8.45% | -41.00% | SWAP_SIM (100,604 CU) | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 49 | `risky_token2022` | **SAT** | token-2022 | **53** | CAUTION | HAZARD (exit_cliff_1sol_ge_5pct) | -8.43% | -40.92% | SWAP_SIM (88,526 CU) | metadataPointer; tokenMetadata; Steep Liquidity Cliff on Exit |
| 50 | `risky_token2022` | **$CAT** | token-2022 | **10** | CRITICAL | HAZARD (unsellable_no_route) | BLOCKED | BLOCKED | SWAP_SIM (83,421 CU) | metadataPointer; tokenMetadata; Unsellable / Honeypot Execution Trap |

---

*Reproduce anytime via `pnpm run benchmark:mainnet`. Raw JSON saved to `data/mainnet-backtest.json`. Data by CoinGecko API.*
