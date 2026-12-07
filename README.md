<div align="center">
  <img src="apps/mobile/public/icon.svg" width="76" height="76" alt="SONDE" />
  <h1>SONDE</h1>
  <p><strong>Real-Time Solana Long-Tail Microstructure MRI, On-Chain BPF Preflight &amp; Biometric Safe-Exit Terminal for Solana Seeker</strong></p>
  <p>
    <strong>Data by CoinGecko API</strong> · Direct Solana Mainnet-Beta RPC (Binary TLV + <code>simulateTransaction</code>) · Jupiter Swap v1 · Solana Mobile Stack (MWA 2.0 &amp; Android 34)
  </p>
</div>

---

## Live Mainnet Empirical Proof (50 Real Solana Mints — Zero Whitelists)

Measured directly on **Solana Mainnet-Beta** (Slots `#478,155,429` – `#478,156,627`, reproducible via `pnpm run benchmark:mainnet` — full dataset in [MAINNET_BACKTEST_REPORT.md](MAINNET_BACKTEST_REPORT.md) & [data/mainnet-backtest.json](data/mainnet-backtest.json)):

| Empirical Metric | Group A (16 Blue-Chips) | Group B (34 Long-Tail / T22 / Risk) | Verified Signal |
|---|---:|---:|---:|
| **Median Survival Score** | **88 / 100** (IQR `85–91`) | **48 / 100** (IQR `10–51`) | **Δ +40.0 pts separation** |
| **Median 1 SOL Exit Haircut** | `-0.06%` | `-8.49%` | **141× higher friction** |
| **Median 10 SOL Exit Haircut** | `-0.14%` | `-40.93%` | **292× cliff convexity** |
| **Risk Classification (`Score < 70`)** | **Precision `97.0%`** (`FP = 1`) | **Recall `94.1%`** (`TP = 32`) | **F1 `95.5%`** (zero whitelists) |
| **Binary TLV + `simulateTransaction`** | **50/50** Binary TLV (`32` Token-2022) | **50/50** Mainnet BPF Dry-Runs (Med `84,334 CU`) | **12** No-Exit traps + **1** live BPF revert caught |
| **Quality & Mobile Footprint** | **74 / 74** Vitest tests · `0` Biome lint errors | **26.6 KB** entry chunk (`9.0 KB` gzip) | **Android 34 APK** (`app-debug.apk`) |

---

## Mobile Flagship Preview (`390×844` OLED · Live Solana Mainnet)

<p align="center">
  <img src="docs/screenshots/01-radar-oled.png" width="22%" alt="SONDE Radar OLED with Featured Mainnet Probes" />
  <img src="docs/screenshots/02-wallet-toly-mri.png" width="22%" alt="SONDE Wallet Portfolio MRI on Toly.sol" />
  <img src="docs/screenshots/03-token-mri-preflight.png" width="22%" alt="SONDE Token MRI with live simulateTransaction BPF Preflight" />
  <img src="docs/screenshots/04-sentinel-calibration.png" width="22%" alt="SONDE Sentinel with 50-Mint Mainnet Empirical Calibration" />
</p>

> **30-Second Judge Comparison (1 Tap on Home):** Tap **`JUP`** (*Clean SPL*), **`USDC`** (*Centralized Issuer Control*, `-0.01%` exit), **`PYUSD`** (*Token-2022 `PermanentDelegate`* binary TLV hard-cap `15 CRITICAL`), or **`Toly.sol`** (*Live Wallet Real-Exit Haircut MRI*) directly from **Featured Mainnet Probes**.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Seeker["Solana Seeker Android 34 / Mobile Web (26.6 KB Entry)"]
    UI["OLED Terminal (Radar · Wallet MRI · Token MRI · Sentinel)"]
    QR["Universal Camera QR (BarcodeDetector + jsQR)"]
    MWA["Mobile Wallet Adapter 2.0 (Seed Vault Biometric Sign)"]
  end

  subgraph API["@sonde/api — Hono Production Gateway (OpenAPI 3.1)"]
    GW["X-Request-Id · Circuit Breakers · BoundedLruCache"]
    MRI["3-Layer MRI Engine (@sonde/core)"]
    DB["SQLite WAL + schema_migrations + FTS5 + 24/7 Pruning"]
    SSE["Live SSE Drift Bus (/api/sentinel/stream)"]
  end

  subgraph Sources["100% Real External Data Sources"]
    CG["CoinGecko API (Onchain Pools · OHLCV · 300-Swap Tape · Multi-Token)"]
    RPC["Solana Mainnet-Beta RPC (Raw Base64 TLV + simulateTransaction)"]
    JUP["Jupiter Swap v1 (4-Size Dual-Leg Round-Trip + Swap Builder)"]
  end

  UI --> GW
  QR --> UI
  UI --> MWA
  GW --> MRI
  MRI --> CG
  MRI --> RPC
  MRI --> JUP
  MRI --> DB
  DB --> SSE
  SSE --> UI
```

---

## Core Engineering Breakthroughs

1. **Layer 1 — Trade-Tape Wash-Bot & Liquidity Microstructure ([washIndex.ts](packages/core/src/math/washIndex.ts), [liquidity.ts](packages/core/src/math/liquidity.ts))**
   - Computes 12-bucket **Logarithmic Trade-Size Shannon Entropy**, **Unique Wallet Ratio**, **Ping-Pong Volume Share**, and **Burstiness Index** on live 300-swap tapes from **CoinGecko Onchain API** (`WBI` 0–100).
   - Computes **Parkinson Range Volatility**, **Amihud Illiquidity (bps/$1k)**, **Multi-Pool HHI**, and honest **`liquidityProvenance`** (`coingecko-pool | jupiter-depth-inferred | unavailable`) to eliminate false sub-$20k penalties during public-tier rate throttling.
2. **Layer 2 — Raw Binary Token-2022 TLV Forensics & Structural Custody Separation ([tlv.ts](packages/core/src/math/tlv.ts), [executionCustodyPillars.ts](packages/core/src/math/executionCustodyPillars.ts))**
   - Walks raw base64 Solana Mainnet account bytes (82B SPL Mint + Token-2022 TLV buffer at offset `166`) to detect `PermanentDelegate`, `TransferHook`, `TransferFeeConfig`, `DefaultAccountState=Frozen`, `NonTransferable`, `MintCloseAuthority`, and `ConfidentialTransferMint`.
   - Structurally separates **Centralized Issuer Control** (classic SPL + verified `<0.8%` 10-SOL institutional exit + clean tape/BPF preflight) from rugpull/honeypot risk with **zero hardcoded symbol whitelists**.
3. **Layer 3 — Empirical Dual-Leg Exit Curves + Live `simulateTransaction` BPF Preflight ([jupiter.ts](apps/api/src/clients/jupiter.ts), [txPreflight.ts](apps/api/src/clients/txPreflight.ts))**
   - Runs 4-tier live dual-leg Jupiter round-trip probes (`0.25`, `1`, `5`, `25` SOL) to compute empirical exit loss and **Max Safe Trade Size** ($\le 2\%$ and $\le 5\%$).
   - Executes real read-only **`simulateTransaction` (`sigVerify: false, replaceRecentBlockhash: true`)** against Solana Mainnet RPC capturing live `rpcSlot`, `unitsConsumed`, BPF validator logs, and program reverts (hard-capping reverting mints `<= 28 CRITICAL`).
4. **Wallet Portfolio MRI — Paper Value vs Real Liquid Exit Value ([walletMriService.ts](apps/api/src/services/walletMriService.ts))**
   - Inspects native SOL + all SPL & Token-2022 accounts on Mainnet RPC, batch-prices via **CoinGecko API**, and simulates full-balance Jupiter exits to separate clean exits, `NO EXIT` (`illiquid`) dust, and `TOXIC` traps.
5. **Production SRE, SQLite WAL + FTS5, OpenAPI 3.1 & B2B Agent Guardrail Oracle**
   - Versioned `schema_migrations`, composite indexes, **SQLite FTS5** instant search (`GET /api/sentinel/search`), 24/7 automatic retention pruning, `BoundedLruCache<K, V>` metrics on `GET /api/ready`, circuit breakers with explicit `stale: true` SQLite SWR fallback, `POST /api/guardrail/evaluate` with SHA-256 receipts, `GET /api/agent-manifest.json`, and `GET /api/openapi.json` (OpenAPI 3.1.0).

---

## CoinGecko API Attribution & Security Compliance

- **Prominent Visible Attribution**: Every view rendering market or on-chain data (Radar, Search, Wallet MRI, Token MRI Header, OHLCV Chart, Trade Tape, Proof Card, Safe-Exit Swap Sheet, and Sentinel Calibration) displays **"Data by CoinGecko API"**.
- **Zero Hardcoded Secrets**: All API keys stay strictly in server-side `.env` (`.env` is gitignored; see [.env.example](.env.example)). Supports `pro`, `demo`, and zero-config `public` mode out of the box.

---

## Quick Start & Verification Commands

```bash
# 1. Install & configure (works immediately in `public` mode with zero keys)
pnpm install
cp .env.example .env

# 2. Full CI verification suite (typecheck + Biome lint + 74 tests + build + Smoke E2E)
pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm test:smoke

# 3. Run unified production server (Mobile Web SPA + /api/* on http://localhost:8787)
pnpm start

# 4. Reproduce the live 50-mint Solana Mainnet empirical backtest
pnpm run benchmark:mainnet

# 5. Build Native Solana Seeker Android 34 APK
# Optional: set VITE_API_BASE_URL=https://your-sonde-api.fly.dev before building APK
pnpm android:sync && pnpm android:apk
# Output: apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

### 1-Click Cloud Deploy (Persistent SQLite WAL Included)
- **Fly.io**: `fly launch --copy-config` using [fly.toml](fly.toml) (mounts `sonde_data` volume at `/app/data` + `/api/ready` health checks).
- **Render**: Connect repo with [render.yaml](render.yaml) (Docker build + persistent disk at `/app/data`).
- **Docker**: `docker build -t sonde . && docker run -p 8787:8787 -v sonde_data:/app/data sonde` using [Dockerfile](Dockerfile).

---

## Documentation
- [50-Mint Solana Mainnet Empirical Backtest Report](MAINNET_BACKTEST_REPORT.md)
- [System Architecture & Quant Math Proofs](ARCHITECTURE.md)
- [Investor Thesis & 90–120s Seeker Demo Script](PITCH_AND_DEMO.md)
- [Solana Mobile dApp Store Manifest](apps/mobile/dapp-store/config.yaml)

---

*Data by CoinGecko API · Built for the Solana "Long Tail" Hackathon — Track Seeker Mobile Apps.*
