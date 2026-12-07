# SONDE — Series-Seed Investor Narrative & 90–120s Seeker Demo Script

## 1. The Seed-Stage Thesis (Why SONDE Becomes the Default Safety & Execution Layer on Solana Mobile)

### The Problem ($10B+ Annual Retail Value Leakage in the Long Tail)
Solana is the global center of long-tail asset creation—tens of thousands of new SPL and Token-2022 pools launch weekly across Raydium, Meteora DLMM, Orca Whirlpools, and PumpSwap. Yet every mobile wallet optimizes for **one-tap impulse entry** while leaving users blind to **exit microstructure**:
- Headline TVL hides liquidity cliffs where our live 50-mint Mainnet backtest measured **-8.49% median 1 SOL exit loss** and **-40.93% median 10 SOL exit loss** on long-tail pools (vs **-0.06%** / **-0.14%** on blue-chips — a **292× cliff convexity gap**).
- Trending feeds reward wash-bot rings recycling fixed-size swaps across a handful of wallets.
- Token-2022 extensions (`PermanentDelegate`, `TransferHook`, `TransferFeeConfig`, `DefaultAccountState=Frozen`) break safety assumptions users carry from legacy SPL tokens.

### Proven Live on Solana Mainnet (Zero Hardcoded Whitelists)
Across **50 real Solana Mainnet mints** (Slots `#478,155,429` – `#478,156,627`, reproducible via `pnpm run benchmark:mainnet`):
- **Precision `97.0%` · Recall `94.1%` · F1 `95.5%`** separating Group B long-tail/risk mints (median **48/100**) from Group A blue-chips (median **88/100**, **Δ +40.0 pts**).
- **50/50** raw binary SPL/Token-2022 TLV decodes (**32** Token-2022 mints), **50/50** live Mainnet `simulateTransaction` BPF preflights (median **84,334 CU**; **1** live BPF revert caught at **28 CRITICAL**), and **12** unsellable/no-exit traps caught at **10 CRITICAL**.
- **74 / 74** automated unit & integration tests passing, **0** lint errors, **26.6 KB** mobile entry chunk (`9.0 KB` gzip), compiled **Android 34 APK**, and Solana dApp Store manifest ready.

### Business Model & Distribution Moat
- **Seeker dApp Store Wedge**: Free pre-trade MRI & Wallet Real-Exit Haircut Scanner builds a daily habit (*"MRI before you sign"*).
- **Pro Trader Tier ($19/mo or SOL stake)**: 1-second CoinGecko Pro Onchain tape streaming, continuous Sentinel drift push alerts, and custom policy guardrails.
- **B2B / AI-Agent Guardrail API (`POST /api/guardrail/evaluate` + OpenAPI 3.1)**: Wallets, Solana Pay terminals, and autonomous agents pay per call for deterministic `ALLOW / WARN / BLOCK` verdicts backed by SHA-256 receipts.

---

## 2. Exact 90–120s Recording Script (Solana Seeker / Android 34 APK)

- **0:00 – 0:15 | The Hook (Home Radar OLED)**
  - Open SONDE on Android/Seeker (`390×844` OLED). Point to **"Data by CoinGecko API"** and the live Solana pool feed.
  - *"Every mobile swap app optimizes for impulse buying—nobody shows you if you can actually exit. SONDE runs a 3-layer microstructure MRI plus live Solana Mainnet `simulateTransaction` before you touch Seed Vault."*

- **0:15 – 0:45 | 30-Second Judge Archetype Comparison (Featured Mainnet Probes)**
  - Tap **`JUP`** (*Clean SPL*): Show **~91 CLEAR**, revoked authorities, `-0.10%` 1 SOL round-trip, and **On-Chain Preflight · `simulateTransaction` · `BPF OK`** with live Solana slot & Compute Units. Expand Validator BPF logs briefly.
  - Go back and tap **`USDC`** (*Issuer Ctrl*): Show how SONDE structurally separates **Centralized Issuer Control** (`CLEAR`, `-0.01%` institutional exit) from rugpulls with **zero whitelists**.
  - Go back and tap **`PYUSD`** (*T22 Delegate*): Show raw **Binary TLV Token-2022 `PermanentDelegate`** hard-capping score to **15 CRITICAL**.

- **0:45 – 1:10 | Wallet Portfolio MRI ("Paper vs Real Liquid Exit Value")**
  - Tap **`Toly.sol`** (*Wallet MRI*): Show live Mainnet slot, native SOL + SPL/Token-2022 accounts, **Paper Value vs Real Liquid Exit Value**, and honest **`NO EXIT`** classification on unsellable dust (`MEANCOIN`).

- **1:10 – 1:35 | Safe-Exit Swap Interlock & MWA 2.0 (Seed Vault)**
  - Open any trending long-tail pool from Radar, scroll to **Exit-Before-You-Enter Curve**, and tap **Simulate & Safe-Exit Swap**.
  - Show live Jupiter dual-leg exit loss + **Hold-to-Arm Haptic Safety Interlock** wired to **Mobile Wallet Adapter 2.0 (Seed Vault)**.

- **1:35 – 1:55 | Sentinel, Mainnet Calibration Proof & Close**
  - Switch to **Sentinel**: show **Mainnet Empirical Calibration (`N=50 real Solana mints`, `Δ +40 pts`, `Precision 97% · Recall 94.1% · F1 95.5%`, `BPF Sim 50/50`)**, SQLite WAL + FTS5 provenance, and **"Data by CoinGecko API"**.
  - *"74 passing tests, 97% real Mainnet precision, live `simulateTransaction`, and compiled Android 34 APK ready for Solana Seeker today. SONDE — MRI before you sign."*
