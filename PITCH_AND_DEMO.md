# SONDE — Series-Seed Investor Narrative & 90–120s Seeker Demo Script

## 1. The Seed-Stage Thesis (Why SONDE Becomes the Default Safety & Execution Layer on Solana Mobile)

### The Problem ($10B+ Annual Retail Value Leakage in the Long Tail)
Solana is the global center of long-tail asset creation across Raydium, Meteora DLMM, Orca Whirlpools, and PumpSwap. Yet every mobile wallet optimizes for **one-tap impulse entry** while leaving users blind to **exit microstructure**:
- Headline TVL hides liquidity cliffs where our live 50-mint Mainnet benchmark measured **-8.45% median 1 SOL exit loss** and **-40.21% median 10 SOL exit loss** on the 9 observed high-haircut exit-cliff mints (vs **-0.17%** / **-0.43%** on the 33 clean liquid executable mints).
- Single-signal heuristics leave major blind spots across both independent external warnings (Jupiter Ultra Shield + RugCheck.xyz) and observed execution outcomes: **Buy-Quote-Only** achieves **69.2% recall** (`81.8% F1`) on external provider warnings (missing `USDG` PermanentDelegate, `BERN` and `FLUXB` transfer fees) and misses **7 of 9** live high-haircut exit cliffs (`2/9` caught); **Token-2022-Only** achieves **59.5% F1** (`45.8%` precision) on external provider warnings while false-flagging all **6** clean liquid Token-2022 pools; **Dual-Quote-Only** reaches **84.6% recall** (`73.3% F1`) on external warnings but remains blind to custody extensions.

### Proven Live on Solana Mainnet (Zero Hardcoded Whitelists, 100% External Independent Ground Truth)
Across **50 real Solana Mainnet mints** (Slots `#478,719,813` – `#478,722,835`, reproducible via `pnpm run benchmark:mainnet`):
- **External Provider Warning Agreement (Jupiter Ultra Shield `50/50` + RugCheck.xyz `50/50`, `critical`/`warning`/`danger` only, zero `info` noise, zero SONDE logic):** SONDE achieves the **highest Recall (`92.3%`, `12/13`)** across all methods — beating Buy-Quote-Only (`69.2%` recall, misses `USDG`/`BERN`/`FLUXB`), Dual-Quote-Only (`84.6%` recall), and Token-2022-Only (`84.6%` recall, `45.8%` precision).
- **Direct Observed Execution Outcomes (Separated):** Catches **7/7** verified unsellable sell-route traps (`isUnsellableTrap`, median `10/100`) and **9/9** high-haircut exit-cliff mints (median `-8.45%` 1 SOL / `-40.21%` 10 SOL, vs Buy-Quote-Only `2/9`), while scoring **33** clean liquid exits at median **`86/100`** (including **`6` clean liquid Token-2022 mints**); **47/50** full executable Jupiter swap dry-runs (`executable_jupiter_swap`, median `84,509 CU`) + **3/50** `PROBE ONLY`.
- **100% Native Solana Seeker App:** Pure **Kotlin + Jetpack Compose** Android 34 app (**zero Capacitor / zero WebView**) with 4 native tabs (**Radar · Wallet Exit-Value MRI · Token MRI · Background Sentinel**), official **`com.solanamobile:mobile-wallet-adapter-clientlib-ktx:2.0.8`**, strict **2-step trader consent** requiring literal JSON `err: null` simulation with original blockhash (`replaceRecentBlockhash: false`), **`WorkManager` (`SentinelExitDepthWorker`)** scanning at each token's user-configured position size with stale-edit guard & `Result.retry()`, fail-closed release signing producing `apksigner v2`-verified **`app-release.apk`** (`minSdk 26` / `targetSdk 34`) + `512×512` PNG store icon, plus **78** TypeScript Vitest + **6** Kotlin JUnit passing tests.

### Business Model & Distribution Moat
- **Seeker dApp Store Wedge:** Free pre-trade Exit-MRI & Background WorkManager Sentinel builds a daily habit (*"MRI before you sign"*).
- **Pro Trader Tier ($19/mo or SOL stake):** High-frequency CoinGecko Pro Onchain tape streaming, continuous Sentinel push alerts, and custom policy guardrails.
- **B2B / AI-Agent Guardrail API (`POST /api/guardrail/evaluate` + `POST /api/swap/prepare` + OpenAPI 3.1):** Wallets, Solana Pay terminals, and autonomous agents pay per call for deterministic `ALLOW / WARN / BLOCK` verdicts and cryptographically bound `SwapGuardEnvelope` transactions.

---

## 2. Exact 90–120s Recording Script (Native Kotlin Jetpack Compose Seeker APK)

- **0:00 – 0:15 | The Hook (Native OLED Radar)**
  - Open SONDE natively on Android 34 / Solana Seeker. Point to **"NATIVE KOTLIN · SEEKER MWA 2.0"** and **"Data by CoinGecko API"**.
  - *"Every mobile swap app optimizes for impulse buying—nobody proves you can actually exit. SONDE is a 100% native Kotlin + Jetpack Compose Seeker app that runs raw binary Token-2022 TLV, live Jupiter dual-leg exit curves, and exact-byte `simulateTransaction` before MWA 2.0 ever signs."*

- **0:15 – 0:45 | 30-Second Judge Archetype Comparison (Featured Mainnet Probes)**
  - Tap **`JUP`** (*Clean SPL*): Show **91 CLEAR**, revoked authorities, `-0.09%` 1 SOL round-trip, and live data source.
  - Tap **`PYUSD`** (*Token-2022 `PermanentDelegate`*): Show raw binary TLV `PermanentDelegate` detection hard-capping score to **15 CRITICAL**.
  - Tap **`BERN`** (*Token-2022 5% `TransferFee`*): Show live epoch-aware `TransferFee` (`500 bps`) + `-10.06%` round-trip cliff (`46 HAZARD`).

- **0:45 – 1:15 | Cryptographically Bound `SwapGuardEnvelope` + MWA 2.0**
  - Tap **Safe-Exit Swap** on `JUP`: show size selector, **Route SHA-256** (`routeFingerprint`), **TxBytes SHA-256** (`txMessageHash`), `simulationScope: executable_jupiter_swap`, and **Connect Solana Wallet via MWA 2.0** (honestly displaying the real connected wallet identity).
  - Switch to a `BLOCK`/unsellable mint to show hard `403 GUARDRAIL_BLOCKED` signing refusal.

- **1:15 – 1:45 | Native Android `WorkManager` Background Sentinel + Close**
  - Switch to **Sentinel**: show `SentinelExitDepthWorker` scheduled every 15 minutes even when the app is closed, tap **Test Alert** to fire a real Android notification, and tap the notification to deep-link straight back into the affected Token MRI.
  - *"92.3% external warning recall across 50 live Mainnet mints, 7/7 verified unsellable sell traps and 9/9 exit cliffs caught, 84 passing tests, and a signed native Kotlin Android 34 release APK ready for Solana Seeker today. SONDE — MRI before you sign."*
