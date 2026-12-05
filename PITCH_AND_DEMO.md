# SONDE — Series-Seed Investor Narrative & 3-Minute Superteam Demo Script

## 1. The Seed-Stage Thesis (Why SONDE Becomes the Default Safety & Execution Layer on Solana Mobile)

### The Problem ($10B+ Annual Retail Value Leakage in the Long Tail)
Solana is the global center of long-tail asset creation—tens of thousands of new SPL and Token-2022 pools launch weekly across Raydium, Meteora DLMM, Orca Whirlpools, and PumpSwap. Yet every mobile wallet and swap interface optimizes for **one-tap impulse entry** while leaving users completely blind to **exit microstructure**:
- Headline TVL hides single-tick liquidity cliffs where a $500 buy moves price 3% and an immediate exit loses 28%.
- Trending tabs reward wash-trading rings recycling fixed-size swaps across 4 wallets.
- Token-2022 extensions (`transferFeeConfig`, `permanentDelegate`, `defaultAccountState: frozen`) silently break assumptions retail users carry over from legacy SPL tokens.

### The Product: SONDE ("MRI Before You Sign")
**SONDE** is the first mobile-native **Long-Tail Microstructure MRI & Biometric Safe-Exit Terminal** purpose-built for **Solana Seeker** and powered by **CoinGecko API**:
1. **Exit-Before-You-Enter Curves**: Before signing, SONDE simulates real multi-size dual-leg Jupiter round-trips (`SOL → Token → SOL`) to plot empirical exit loss and compute exact Max Safe Position Size ($\le 2\%$ / $\le 5\%$ friction).
2. **Real Trade-Tape Forensics**: Computes Shannon trade-size entropy, wallet uniqueness, and ping-pong loop volume directly on live CoinGecko Onchain 300-swap tapes.
3. **Cryptographic Dual-Source Verification**: Inspects Solana Mainnet RPC `getAccountInfo(jsonParsed)` in parallel with CoinGecko Token Info to catch Token-2022 seizure/tax extensions and stale indexer mismatches.
4. **Seeker Native Ergonomics**: Point-and-Scan Camera QR/Solana Pay MRI, thumb-first fintech UI, Watchlist Sentinel with Android local notifications, and a **Hold-to-Arm Haptic Safety Interlock** wired directly into **Mobile Wallet Adapter 2.0 (Seed Vault)**.

### Business Model & Distribution Moat
- **Organic Seeker dApp Store Wedge**: Zero-fee core MRI & honest execution protection builds daily pre-trade habit ("Never ape without SONDE").
- **Pro Trader Subscription ($19/mo or SOL staking tier)**: Continuous background Sentinel sweeps, 1-second Pro CoinGecko Onchain tape streaming, whale-exit push alerts, and custom slippage guards.
- **B2B Guardrail SDK / API**: Wallets, Solana Pay merchants, and AI trading agents license SONDE's `Survival Index` + `Round-Trip Exit Curve` endpoint to block honeypots and asymmetric traps programmatically before signing.

---

## 2. High-Impact 3-Minute Demo Script (Superteam Earn Video Submission)

- **0:00 – 0:25 | The Hook (On Seeker / Mobile Viewport)**
  - Open SONDE to the live **Radar** view (`Data by CoinGecko API` clearly visible at top).
  - *"Every day on Solana, retail mobile traders lose millions clicking into trending long-tail tokens that look liquid on the surface—until they try to sell. SONDE gives every Solana Seeker user an institutional microstructure MRI in under 2 seconds before they ever touch Seed Vault."*

- **0:25 – 1:15 | Live 3-Layer MRI on a Real Trending Long-Tail Token**
  - Tap the #1 live trending long-tail pool from CoinGecko Onchain.
  - Watch the **0–100 Survival Index**, **Forensic Findings**, and **Exit-Before-You-Enter Curve** populate live.
  - Point out the exact live numbers: *"Look at the empirical Jupiter dual-leg curve: buying 1 SOL looks like a small buy impact, yet exiting immediately back to SOL loses X%—and our max-safe-size math tells you immediately how much SOL can enter safely under 2% friction."*
  - Scroll through the **OHLCV Candlestick Chart** (toggle `5m` / `15m` / `1h` with live touch crosshair + Parkinson Range Volatility), **Trade-Tape Wash Forensics** (Shannon entropy, unique wallets, ping-pong volume share computed on live CoinGecko `/trades`), and **Direct Solana Mainnet RPC Custody** (`SPL` vs `Token-2022`, live Slot #, Mint/Freeze revocation, Top-10 concentration bar).

- **1:15 – 1:55 | Point-and-Scan QR MRI + Benchmark Comparison**
  - Tap the center **QR Scan** button in the thumb bar.
  - Show live camera reticle + paste/tap `JUP` benchmark (`JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`).
  - Contrast the clean institutional `CLEAR` verdict (`< 0.5%` 1 SOL round-trip loss, deep multi-pool reserves, revoked authorities) against the thin long-tail pool just inspected.

- **1:55 – 2:40 | Biometric Haptic Safety Interlock & MWA 2.0 Safe-Exit Swap**
  - Tap **Simulate & Safe-Exit Swap**. Select `1 SOL` with one thumb.
  - Show live dual-leg quote + **Hold-to-Arm Haptic Safety Interlock** engaging automatically on hazardous tokens (and hard-blocking unsellable honeypots).
  - Tap **Build Verifiable Unsigned Jupiter Tx / Sign via Seeker Seed Vault**—show real live Jupiter `VersionedTransaction` payload ready for MWA 2.0 `signAndSendTransactions` without private keys ever leaving Seeker.

- **2:40 – 3:00 | Seeker Sentinel & Native Android Readiness**
  - Switch to the **Sentinel** tab: show guarded watchlist tokens, alert guardrail sliders, live CoinGecko API tier & Solana Mainnet slot telemetry, and hit **Sweep Now** to trigger live re-verification + Android notifications.
  - Close: *"100% real CoinGecko API data, direct Solana RPC forensics, live Jupiter exit math, and Android 34 / dApp Store ready today. SONDE — MRI before you sign."*
