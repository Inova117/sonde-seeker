<div align="center">
  <img src="apps/mobile/public/icon.svg" width="76" height="76" alt="SONDE" />
  <h1>SONDE</h1>
  <p><strong>100% Native Kotlin + Jetpack Compose Solana Seeker Long-Tail Exit-MRI, Epoch-Aware Binary Token-2022 TLV &amp; Bound MWA 2.0 Safe-Exit Terminal</strong></p>
  <p>
    <strong>Data by CoinGecko API</strong> · Direct Solana Mainnet-Beta RPC (Raw Binary Epoch-Aware TLV + <code>simulateTransaction</code>) · Jupiter Swap v1 · Official Solana Mobile Kotlin SDK (<code>mobile-wallet-adapter-clientlib-ktx:2.0.8</code>)
  </p>
  <p>
    <strong>Installable Signed Release APK (APK Signature Scheme v2 · Android 34 / Seeker):</strong><br/>
    <a href="https://github.com/Inova117/sonde-seeker/releases/download/v0.9.0-native/app-release.apk">Download <code>app-release.apk</code> (v0.9.0-native)</a> · <a href="https://github.com/Inova117/sonde-seeker/releases/tag/v0.9.0-native">GitHub Release Notes</a>
  </p>
</div>

---

## Native Solana Seeker Android 34 Architecture (Zero WebView / Zero Capacitor)

SONDE ships two cleanly separated surfaces in one monorepo:

1. **Primary Track Deliverable — 100% Native Kotlin + Jetpack Compose Android 34 App ([apps/mobile/android/](apps/mobile/android/)):**
   - Pure `ComponentActivity` + Jetpack Compose OLED `#000000` UI (**zero Capacitor, zero WebView, zero Cordova** — verified `0` matches inside `app-release.apk`) with 4 native tabs (**Radar · Wallet Exit-Value MRI · Token MRI · Background Sentinel**).
   - Official Solana Mobile Kotlin SDK **`com.solanamobile:mobile-wallet-adapter-clientlib-ktx:2.0.8`** (`MobileWalletAdapter` + `ActivityResultSender`), reporting actual connected `accountLabel` / `walletUriBase` (never hardcoded) and enforcing a **2-step trader consent flow** bound to exact `txMessageHash` + `err: null` simulation with the original blockhash (`replaceRecentBlockhash: false`).
   - Native Android **`androidx.work.WorkManager` (`SentinelExitDepthWorker`)** polling watched mints at each token's **user-configured position size** every 15 minutes, merging updates atomically, preserving verified state & returning `Result.retry()` on upstream outages, and dispatching Android `NotificationChannel` alerts with deep-link `PendingIntent`s.
   - Configurable `BuildConfig.SONDE_API_BASE` (`-PSONDE_API_BASE=...`, optional self-hosted backend) **plus direct on-device Kotlin OkHttp fallback** straight to Solana Mainnet RPC (`getAccountInfo` raw base64 + `getEpochInfo` + `simulateTransaction`), Jupiter Swap v1, and CoinGecko Onchain API so a clean APK install works immediately out of the box with zero external backend required.
   - Aligned **`minSdk = 26` / `targetSdk = 34`** across Gradle and both Solana Mobile Publisher Portal manifests (`dapp-store/config.yaml`, `apps/mobile/dapp-store/config.yaml`), producing both `app-debug.apk` and `apksigner v2`-verified signed **`app-release.apk`**.
2. **Web Demo Companion & Production API Gateway ([apps/mobile/src/](apps/mobile/src/) + [apps/api/](apps/api/) + [packages/core/](packages/core/)):**
   - Full React + Vite browser companion served alongside the Hono REST/SSE/OpenAPI 3.1 gateway for instant desktop/mobile browser testing and B2B/AI-Agent pre-trade guardrails.

---

## Independent External Ground-Truth Validation & Mainnet Benchmark

Measured live across **50 real Solana Mainnet mints** (Slots `#478,719,813` – `#478,722,835`, reproducible via `pnpm run benchmark:mainnet` — full dataset in [MAINNET_BACKTEST_REPORT.md](MAINNET_BACKTEST_REPORT.md) & [data/mainnet-backtest.json](data/mainnet-backtest.json)).

### 1. External Provider Warning Agreement (Zero SONDE Logic, Zero `info` Noise)
Every mint is labeled independently by live **Jupiter Ultra Shield API** (`50/50` covered, `critical` / custody-or-fee `warning` only) + **RugCheck.xyz Public Summary API** (`50/50` covered, `danger` risks only; `0` unknowns; `13` external hazards vs `37` external clean):

| Method (vs External Jupiter Shield + RugCheck Warnings) | Evaluated | TP | FP | TN | FN | Precision | **Recall** | Specificity | F1 Score |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **SONDE Multi-Pillar Exit-MRI (`Score < 65`)** | 50 | 12 | 10 | 27 | 1 | 54.5% | **92.3%** | 73.0% | 68.6% |
| Dual-Quote-Only Baseline | 50 | 11 | 6 | 31 | 2 | 64.7% | 84.6% | 83.8% | 73.3% |
| Buy-Quote-Only Baseline | 50 | 9 | 0 | 37 | 4 | 100.0% | 69.2% | 100.0% | 81.8% |
| Token-2022-Only Baseline | 50 | 11 | 13 | 24 | 2 | 45.8% | 84.6% | 64.9% | 59.5% |

### 2. Direct Observed Sell-Route Failure & High-Haircut Execution Outcomes (Separated)
Pure live Jupiter execution outcomes (zero custody/TLV rules mixed into the outcome label):

| Execution Outcome Cohort | Mints | Median SONDE | Median 1 SOL RT | Median 10 SOL RT | SONDE (`< 65`) | Buy-Quote-Only | Token-2022-Only |
|---|---:|---:|---:|---:|---:|---:|---:|
| Verified Unsellable Sell-Route Trap (`isUnsellableTrap`) | **7** | **10 / 100** | -99.40% (n=1) | -99.94% (n=1) | **7 / 7** | 6 / 7 | 6 / 7 |
| No Buy Route / Unquotable (`isUnsellableTrap: false`) | **1** | **54 / 100** | NO EXIT | NO EXIT | **1 / 1** | 1 / 1 | 1 / 1 |
| Observed High-Haircut Cliff (`1 SOL >= 5%` / `10 SOL >= 20%`) | **9** | **52 / 100** | -8.45% | -40.21% | **9 / 9** | 2 / 9 | 9 / 9 |
| Observed Clean Executable Exit | **33** | **86 / 100** | -0.17% | -0.43% | 5 / 33 | 0 / 33 | 8 / 33 |

- **Exact Preflight Scope Coverage (Zero Inflated Counts):** **`47/50`** full executable Jupiter swap dry-runs (`executable_jupiter_swap`, median `84,509 CU`) + **`3/50`** compute-budget account-load probes (`account_load_probe_only`, explicitly labeled `PROBE ONLY`) + **`0/50`** upstream exclusions.
- **Automated Verification:** **78 / 78** TypeScript Vitest tests + **6 / 6** Native Kotlin JUnit tests (`BinaryTlvDecoderTest`), `0` Biome lint errors, fail-closed `apksigner v2`-verified signed release APK (`pnpm android:apk`).

---

## Web Demo Companion Preview (`390×844` OLED · Live Solana Mainnet)

<p align="center">
  <img src="docs/screenshots/01-radar-oled.png" width="22%" alt="SONDE Radar OLED with Featured Mainnet Probes" />
  <img src="docs/screenshots/02-wallet-toly-mri.png" width="22%" alt="SONDE Wallet Portfolio MRI on Toly.sol" />
  <img src="docs/screenshots/03-token-mri-preflight.png" width="22%" alt="SONDE Token MRI with Honest Preflight Scope" />
  <img src="docs/screenshots/04-sentinel-calibration.png" width="22%" alt="SONDE Sentinel with 50-Mint Mainnet Calibration" />
</p>

> **30-Second Judge Comparison (1 Tap on Home):** Tap **`JUP`** (*Clean SPL*), **`USDC`** (*Issuer Controls*), **`PYUSD`** (*Token-2022 `PermanentDelegate`*), **`BERN`** (*Token-2022 5% `TransferFee`*), or **`Toly.sol`** (*Live Wallet Real-Exit Haircut MRI*) directly from **Featured Mainnet Probes**.

---

## System Architecture

```mermaid
flowchart LR
  subgraph NativeAndroid["Native Kotlin + Jetpack Compose Android 34 APK (Zero WebView)"]
    UI["OLED Jetpack Compose UI (Radar · Token MRI · Sentinel · Bound Swap)"]
    MWA["Official MWA 2.0 Kotlin SDK (mobile-wallet-adapter-clientlib-ktx:2.0.8)"]
    WM["Android WorkManager (SentinelExitDepthWorker + Deep-Link Notifications)"]
    TLV["On-Device Binary Epoch-Aware TLV + SwapGuardEnvelope SHA-256 Verifier"]
  end

  subgraph API["@sonde/api — Hono Gateway + Web Demo Companion (OpenAPI 3.1)"]
    GW["SwapGuardEnvelope Enforcement (403/409/503) · Circuit Breakers · LRU"]
    MRI["3-Layer MRI Engine (@sonde/core)"]
    DB["SQLite WAL + schema_migrations + FTS5 + 24/7 Pruning"]
  end

  subgraph Sources["100% Live Solana Mainnet Data Sources"]
    CG["CoinGecko API (Onchain Pools · OHLCV · 300-Swap Tape · Multi-Token)"]
    RPC["Solana Mainnet-Beta RPC (Raw Base64 TLV + getEpochInfo + simulateTransaction)"]
    JUP["Jupiter Swap v1 (Dual-Leg Round-Trip + Exact Unsigned Swap Tx)"]
  end

  UI --> TLV
  TLV --> MWA
  WM --> UI
  UI --> GW
  UI -. "Direct On-Device Fallback" .-> Sources
  GW --> MRI
  MRI --> Sources
  MRI --> DB
```

---

## Core Engineering Guarantees

1. **Cryptographically Bound `SwapGuardEnvelope` ([swapGuardService.ts](apps/api/src/services/swapGuardService.ts), [SondeRepository.kt](apps/mobile/android/app/src/main/java/app/sonde/seeker/data/SondeRepository.kt))**
   - Binds `(mint, connectedWallet, inputAmountLamports, minOutputAmountRaw, routeFingerprint, quoteExpiresAt, exitVerdict, txMessageHash)`.
   - `POST /api/swap/prepare` hard-blocks stale quotes (`409 QUOTE_EXPIRED`), altered routes (`409 ROUTE_MISMATCH`), hazardous exit verdicts (`403 GUARDRAIL_BLOCKED`), upstream evidence gaps (`503 EXIT_EVIDENCE_UNAVAILABLE`), and reverting BPF dry-runs (`403 PREFLIGHT_REVERTED`).
   - Runs `simulateTransaction` on the **exact unsigned Jupiter swap bytes for the connected wallet** and verifies `SHA-256(txBytes) === guardEnvelope.txMessageHash` client-side before invoking MWA 2.0 signing.
2. **Epoch-Aware Raw Binary Token-2022 TLV & Owner Enforcement ([tlv.ts](packages/core/src/math/tlv.ts), [BinaryTlvDecoder.kt](apps/mobile/android/app/src/main/java/app/sonde/seeker/data/BinaryTlvDecoder.kt))**
   - Strictly rejects unrecognized account owners (must be `SPL_TOKEN_PROGRAM_ID` or `TOKEN_2022_PROGRAM_ID`).
   - Never marks truncated TLV headers/bodies as verified (`tlvVerified: false, tlvTruncated: true`).
   - Selects `newerTransferFee` vs `olderTransferFee` by comparing live Solana cluster `getEpochInfo().epoch` against `transferFeeConfig.newerEpoch`.
3. **Upstream Error vs Honeypot Separation & Honest Preflight Scope ([jupiter.ts](apps/api/src/clients/jupiter.ts), [txPreflight.ts](apps/api/src/clients/txPreflight.ts))**
   - HTTP `429`/`5xx`/network errors return `errorKind: 'upstream_error'` (`verdict: 'evidence_unavailable'`, never false-flagged as honeypot); only genuine `no_route` sell traps trigger `verdict: 'unsellable'`.
   - Explicitly separates executable Jupiter swap dry-runs (`isFullSwapSimulation: true, simulationScope: 'executable_jupiter_swap'`) from mint account-load probes (`isFullSwapSimulation: false, simulationScope: 'account_load_probe_only'`).
4. **3-Layer Microstructure & Wallet Real-Exit Haircut Engine ([washIndex.ts](packages/core/src/math/washIndex.ts), [walletMriService.ts](apps/api/src/services/walletMriService.ts))**
   - Shannon trade-size entropy, unique trader ratio, ping-pong volume share, Parkinson volatility, Amihud illiquidity, HHI, and live Wallet Portfolio MRI ("Paper Value vs Real Liquid Exit Value").

---

## CoinGecko API Attribution & Security Compliance

- **Visible Attribution Everywhere:** Every native Jetpack Compose screen (`AttributionFooter`) and every Web Demo Companion view displays **"Data by CoinGecko API"**.
- **Zero Committed Secrets or Keystores:** `.env`, `*.jks`, and `*.keystore` are strictly gitignored (see [.env.example](.env.example)). Supports `pro`, `demo`, and zero-config `public` mode out of the box.

---

## Quick Start & Verification Commands

```bash
# 1. Install dependencies (zero keys required in public mode)
pnpm install
cp .env.example .env

# 2. Full TypeScript verification (typecheck + Biome lint + 78 Vitest tests + build + Smoke E2E)
pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm test:smoke

# 3. Build 100% Native Kotlin + Jetpack Compose Android 34 APKs & run JVM unit tests
# Works out of the box directly against Solana Mainnet RPC + Jupiter v1 + CoinGecko API;
# optionally point to a self-hosted SONDE API via `-PSONDE_API_BASE=https://your-host.example`
pnpm android:apk
# Outputs:
#   apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
#   apps/mobile/android/app/build/outputs/apk/release/app-release.apk

# 4. Run unified API + Web Demo Companion server (http://localhost:8787)
pnpm start

# 5. Reproduce the live 50-mint Mainnet benchmark + external Jupiter Shield / RugCheck ground truth
pnpm run benchmark:mainnet

# 6. Publish to Solana Mobile dApp Store (Current Publisher Portal + @solana-mobile/dapp-store-cli)
# Upload signed release APK + 512x512 PNG store icon (`dapp-store/assets/icon-512.png`) via
# Solana Mobile Publisher Portal (https://publish.solanamobile.com) and `@solana-mobile/dapp-store-cli`
# following https://docs.solanamobile.com/dapp-publishing/overview (`dapp-store/config.yaml`, minSdk 26, targetSdk 34).
```

### Signed Android 34 Release Build & Store Assets
- **Build & Verify Release APK Locally:** Run `pnpm android:apk` (with `SONDE_KEYSTORE_PATH` / local `apps/mobile/android/app/sonde-release.jks`; release signing fails closed if keystore is missing). Output is generated at `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (gitignored build artifact; verify via `apksigner verify`). Default `BuildConfig.SONDE_API_BASE` is `""`, meaning no custom backend server is required (the APK queries Solana Mainnet RPC + Jupiter v1 + CoinGecko Onchain API directly from the device).
- **dApp Store 512×512 Opaque PNG Icon:** [dapp-store/assets/icon-512.png](dapp-store/assets/icon-512.png)
- **dApp Store 1200×600 Opaque PNG Banner:** [dapp-store/assets/banner-1200x600.png](dapp-store/assets/banner-1200x600.png)
- **dApp Store 1080×1920 (9:16) Portrait Screenshots:** [dapp-store/assets/screenshots/](dapp-store/assets/screenshots/)
- **Publisher Manifests & Legal Docs:** [dapp-store/config.yaml](dapp-store/config.yaml), [apps/mobile/dapp-store/config.yaml](apps/mobile/dapp-store/config.yaml), [docs/PRIVACY.md](docs/PRIVACY.md), [docs/TERMS.md](docs/TERMS.md)

---

## Documentation
- [50-Mint Independent External Ground-Truth & Mainnet Benchmark](MAINNET_BACKTEST_REPORT.md)
- [Live Mainnet Forensic Study](REAL_SOLANA_FINDINGS.md)
- [System Architecture & Quant Math Proofs](ARCHITECTURE.md)
- [Investor Thesis & 90–120s Seeker Demo Script](PITCH_AND_DEMO.md)
- [Solana Mobile Publisher Portal Manifest](dapp-store/config.yaml)

---

*Data by CoinGecko API · Built for the Solana "Long Tail" Hackathon — Track Seeker Mobile Apps.*
