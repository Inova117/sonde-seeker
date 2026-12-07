<div align="center">
  <img src="apps/mobile/public/icon.svg" width="76" height="76" alt="SONDE" />
  <h1>SONDE</h1>
  <p><strong>100% Native Kotlin + Jetpack Compose Solana Seeker Long-Tail Exit-MRI, Epoch-Aware Binary Token-2022 TLV &amp; Bound MWA 2.0 Safe-Exit Terminal</strong></p>
  <p>
    <strong>Data by CoinGecko API</strong> · Direct Solana Mainnet-Beta RPC (Raw Binary Epoch-Aware TLV + <code>simulateTransaction</code>) · Jupiter Swap v1 · Official Solana Mobile Kotlin SDK (<code>mobile-wallet-adapter-clientlib-ktx:2.0.8</code>)
  </p>
</div>

---

## Native Solana Seeker Android 34 Architecture (Zero WebView / Zero Capacitor)

SONDE ships two cleanly separated surfaces in one monorepo:

1. **Primary Track Deliverable — 100% Native Kotlin + Jetpack Compose Android 34 App ([apps/mobile/android/](apps/mobile/android/)):**
   - Pure `ComponentActivity` + Jetpack Compose OLED `#000000` UI (**zero Capacitor, zero WebView, zero Cordova** — verified `0` matches inside `app-release.apk`).
   - Official Solana Mobile Kotlin SDK **`com.solanamobile:mobile-wallet-adapter-clientlib-ktx:2.0.8`** (`MobileWalletAdapter` + `ActivityResultSender`, reporting actual connected `accountLabel` / `walletUriBase` — never hardcoded).
   - Native Android **`androidx.work.WorkManager` (`SentinelExitDepthWorker`)** polling watched mints every 15 minutes in the background and dispatching real Android `NotificationChannel` alerts with deep-link `PendingIntent`s directly into the affected token's MRI screen.
   - Configured `BuildConfig.SONDE_API_BASE` HTTPS backend **plus direct on-device Kotlin OkHttp fallback** straight to Solana Mainnet RPC (`getAccountInfo` raw base64 + `getEpochInfo` + `simulateTransaction`), Jupiter Swap v1, and CoinGecko Onchain API so a clean APK install works immediately out of the box.
   - Aligned **`minSdk = 26` / `targetSdk = 34`** across Gradle and both Solana Mobile dApp Store manifests (`dapp-store/config.yaml`, `apps/mobile/dapp-store/config.yaml`), producing both `app-debug.apk` and `apksigner v2`-verified signed **`app-release.apk`**.
2. **Web Demo Companion & Production API Gateway ([apps/mobile/src/](apps/mobile/src/) + [apps/api/](apps/api/) + [packages/core/](packages/core/)):**
   - Full React + Vite browser companion served alongside the Hono REST/SSE/OpenAPI 3.1 gateway for instant desktop/mobile browser testing and B2B/AI-Agent pre-trade guardrails.

---

## Non-Circular Mainnet Outcome Benchmark & 4-Way Baseline Comparison

Measured live on **50 real Solana Mainnet mints** (Slots `#478,719,813` – `#478,722,835`, reproducible via `pnpm run benchmark:mainnet` — full dataset in [MAINNET_BACKTEST_REPORT.md](MAINNET_BACKTEST_REPORT.md) & [data/mainnet-backtest.json](data/mainnet-backtest.json)).

Instead of circular pool-discovery labels, every mint is evaluated against **observable Mainnet execution & custody hazards** (`no_route` sell trap, `1 SOL RT >= 5%`, `10 SOL RT >= 20%`, destructive binary Token-2022 TLV `PermanentDelegate` / `NonTransferable` / `Frozen` / `TransferFee >= 100 bps`, or live executable swap BPF revert) across a **4-quadrant cohort containing 6 clean liquid Token-2022 mints AND 2 risky SPL-legacy mints**:

| Method | Detection Rule | Evaluated | TP | FP | TN | FN | Precision | Recall | Specificity | **F1 Score** |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **SONDE Multi-Pillar Exit-MRI** | Survival Score `< 65` (TLV + Dual-Leg Exit + Microstructure + Preflight) | 50 | 20 | 2 | 28 | 0 | **90.9%** | **100.0%** | **93.3%** | **95.2%** |
| Token-2022-Only Baseline | Flag every `token-2022` mint | 50 | 18 | 6 | 24 | 2 | 75.0% | 90.0% | 80.0% | 81.8% |
| Buy-Quote-Only Baseline | Flag 1 SOL buy price impact `>= 5%` or missing buy quote | 50 | 9 | 0 | 30 | 11 | 100.0% | 45.0% | 100.0% | 62.1% |
| Static Authority-Only Baseline | Flag active Mint or Freeze authority | 50 | 3 | 8 | 22 | 17 | 27.3% | 15.0% | 73.3% | 19.4% |

- **Score Separation:** Observed Healthy Executable median **`86 / 100`** (IQR `81–91`, median 1 SOL RT `-0.36%`) vs Observed Execution Hazard median **`37 / 100`** (IQR `10–52`, median 1 SOL RT `-8.43%`, 10 SOL RT `-29.01%`) — **`Δ +49.0 pts`**.
- **Honest Preflight Scope Coverage (Zero Inflated Counts):** **`47/50`** full executable Jupiter swap BPF simulations (`executable_jupiter_swap`, median `84,509 CU`) + **`3/50`** compute-budget account-load probes (`account_load_probe_only`, explicitly labeled `PROBE ONLY` — never counted as full swap simulations) + **`0/50`** upstream exclusions.
- **Automated Verification:** **78 / 78** TypeScript Vitest tests + **3 / 3** Native Kotlin JUnit tests (`BinaryTlvDecoderTest`), `0` Biome lint errors, `apksigner v2` verified signed **`app-release.apk`**.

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
# Optional: pass -PSONDE_API_BASE=https://your-sonde-api.fly.dev
pnpm android:apk
# Outputs:
#   apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
#   apps/mobile/android/app/build/outputs/apk/release/app-release.apk

# 4. Run unified API + Web Demo Companion server (http://localhost:8787)
pnpm start

# 5. Reproduce the live 50-mint non-circular Solana Mainnet benchmark
pnpm run benchmark:mainnet
```

---

## Documentation
- [50-Mint Non-Circular Mainnet Outcome Benchmark & 4-Way Baselines](MAINNET_BACKTEST_REPORT.md)
- [Live Mainnet Forensic Study](REAL_SOLANA_FINDINGS.md)
- [System Architecture & Quant Math Proofs](ARCHITECTURE.md)
- [Investor Thesis & 90–120s Seeker Demo Script](PITCH_AND_DEMO.md)
- [Solana Mobile dApp Store Manifest](dapp-store/config.yaml)

---

*Data by CoinGecko API · Built for the Solana "Long Tail" Hackathon — Track Seeker Mobile Apps.*
