<div align="center">
  <img src="apps/mobile/public/icon.svg" width="76" height="76" alt="SONDE" />
  <h1>SONDE</h1>
  <p><strong>Real-Time Long-Tail Microstructure MRI &amp; Biometric Safe-Exit Terminal for Solana Seeker</strong></p>
  <p>
    <strong>Data by CoinGecko API</strong> · Direct Solana Mainnet-Beta RPC · Jupiter Swap v1 · Solana Mobile Stack (MWA 2.0 &amp; Android 34)
  </p>
</div>

---

## Why SONDE Exists

Solana's long-tail economy moves at mobile speed—yet every mobile wallet and swap interface optimizes for **one-tap impulse entry** while leaving retail traders completely blind to **exit microstructure**:

- **Liquidity Cliffs & Asymmetric Exit Traps**: A pool displaying `$150k TVL` can still nuke a `$500` exit by 25%+ due to empty CLMM/DLMM tick ranges, honeypot hooks, or Token-2022 hidden transfer fees.
- **Wash-Volume & Bot Swarms**: Surface 24h volume metrics are trivially spoofed by 3–5 wallets ping-ponging fixed-size swaps to hijack trending feeds.
- **Custody & Token-2022 Hazards**: Active `mintAuthority`, `freezeAuthority`, or Token-2022 `permanentDelegate` extensions allow issuers to dilute, freeze, or seize balances without consent.

**SONDE ("MRI Before You Sign")** gives Solana Seeker users a sub-2-second institutional-grade microstructure MRI before they ever touch Seed Vault.

---

## Core Engineering & Technical Breakthroughs (V2)

1. **Live Trade-Tape Wash & Bot Forensics ([washIndex.ts](packages/core/src/math/washIndex.ts))**
   - Pulls live swap-by-swap tapes (up to **300 individual on-chain trades**) from **CoinGecko Onchain API** (`/networks/solana/pools/{pool}/trades`).
   - Computes **12-bucket Logarithmic Trade-Size Shannon Entropy**, **Unique Wallet Ratio**, **Ping-Pong Volume Share** (same-address symmetrical buy/sell recycling), **Inter-Arrival Burstiness Index**, and **Anomalous Trade Ratio** → auditable **Wash-Bot Index (`WBI` 0–100)**.
2. **Liquidity Microstructure & Multi-Pool Fragmentation ([liquidity.ts](packages/core/src/math/liquidity.ts))**
   - Computes **Parkinson High-Low Range Volatility** and **Amihud Illiquidity (bps per $1,000 traded)** directly on live CoinGecko Onchain OHLCV candlesticks (`5m`, `15m`, `1h`).
   - Computes **Herfindahl-Hirschman Index (HHI)** across all Solana pools for the token to flag single-pool fragility.
3. **Dual-Source On-Chain Custody & Token-2022 Verification ([solanaRpc.ts](apps/api/src/clients/solanaRpc.ts) + [forensics.ts](packages/core/src/math/forensics.ts))**
   - Directly queries **Solana Mainnet-Beta RPC (`getAccountInfo` with `jsonParsed`)** to inspect SPL Token vs **Token-2022 (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`)** extensions (`transferFeeConfig`, `permanentDelegate`, `nonTransferable`, `defaultAccountState`) and `mintAuthority`/`freezeAuthority`.
   - Cross-verifies direct RPC state against CoinGecko `/tokens/{mint}/info` holder distribution & authority metadata to catch stale indexer discrepancies.
4. **"Exit-Before-You-Enter" Empirical Round-Trip Curve ([jupiter.ts](apps/api/src/clients/jupiter.ts) + [roundTrip.ts](packages/core/src/math/roundTrip.ts))**
   - Runs **live 4-tier dual-leg Jupiter Swap v1 probes** (`0.25`, `1`, `5`, `25` SOL: `SOL → Token` immediately followed by `Token → SOL` on the exact output amount).
   - Plots **Buy Impact vs Empirical Round-Trip Exit Loss**, mathematically interpolates **Max Safe Trade Size** ($\le 2\%$ and $\le 5\%$ friction), and **hard-blocks unsellable honeypots**.
5. **Wallet Portfolio MRI — "Paper Value vs Real Liquid Exit Value" ([walletMriService.ts](apps/api/src/services/walletMriService.ts) + [WalletView.tsx](apps/mobile/src/views/WalletView.tsx))**
   - Queries native SOL + all SPL & Token-2022 accounts directly on Solana Mainnet RPC (`getTokenAccountsByOwner`), batch-prices via **CoinGecko API** (`/tokens/multi`), inspects on-chain mint authorities/Token-2022 flags, and simulates full-balance Jupiter exits to calculate **Real Liquid Exit Value**, **Hidden Exit Haircut %**, and **Trapped Toxic Value**.
6. **SQLite WAL Historical Risk Drift + Live SSE Sentinel ([store.ts](apps/api/src/db/store.ts) + [drift.ts](packages/core/src/math/drift.ts) + [sentinelBus.ts](apps/api/src/services/sentinelBus.ts))**
   - Persists `mri_snapshots`, `watchlist_entries`, and `anomaly_alerts` using Node's native `node:sqlite` in WAL mode.
   - Automatically detects `SCORE_DROP`, `LIQUIDITY_DRAIN`, `WASH_SPIKE`, `EXIT_FRICTION_SPIKE`, and `AUTHORITY_CHANGE` over time, streaming live events via **SSE (`GET /api/sentinel/stream`)** to the mobile Sentinel & MRI Drift sparkline.
7. **B2B / Autonomous AI-Agent Pre-Trade Guardrail Oracle ([guardrailService.ts](apps/api/src/services/guardrailService.ts))**
   - Exposes `POST /api/guardrail/evaluate` returning deterministic `ALLOW / WARN / BLOCK`, `maxSafeSol`, itemized rule violations, and a cryptographic **SHA-256 verification receipt**, plus machine-readable `GET /api/agent-manifest.json`.
8. **Solana Seeker Native Experience & Android 34 Packaging (`apps/mobile`)**
   - **Universal Camera QR Scanner ([QrScannerSheet.tsx](apps/mobile/src/components/QrScannerSheet.tsx))**: Native `BarcodeDetector` + universal offscreen `<canvas>` **`jsQR`** decoder for 100% Android WebView & browser coverage (`solana:` URIs, Base58 mints, explorer URLs).
   - **Shareable SHA-256 MRI Proof Card ([MriProofCardModal.tsx](apps/mobile/src/components/MriProofCardModal.tsx))** & **Side-by-Side Comparator ([CompareSheet.tsx](apps/mobile/src/components/CompareSheet.tsx))**.
   - **Hold-to-Arm Haptic Safety Interlock** wired to **Mobile Wallet Adapter 2.0 (Seed Vault)**.
   - **Compiled Android 34 APK** + Solana Mobile dApp Store Publisher Manifest ([apps/mobile/dapp-store/config.yaml](apps/mobile/dapp-store/config.yaml)).

---

## CoinGecko API Usage & Attribution Compliance

- **Prominent Visible Attribution**: Every screen displaying market or on-chain data (Radar, Search, Token MRI Header, OHLCV Chart, Trade Tape, Safe-Exit Swap Sheet, and Seeker Sentinel) renders **"Data by CoinGecko API"** cleanly via `AttributionBadge`.
- **Deep CoinGecko Endpoint Integration**:
  - `GET /networks/solana/trending_pools`
  - `GET /networks/solana/new_pools`
  - `GET /networks/solana/pools`
  - `GET /search/pools?network=solana`
  - `GET /networks/solana/tokens/{mint}?include=top_pools`
  - `GET /networks/solana/tokens/{mint}/info`
  - `GET /networks/solana/pools/{pool}/ohlcv/{timeframe}`
  - `GET /networks/solana/pools/{pool}/trades`
  - `GET /api/v3/simple/price?ids=solana&vs_currencies=usd`
- **Strict API Key Security**: Zero API keys are ever hardcoded or committed. Keys live strictly in server-side `.env` (`.env` is gitignored; see [.env.example](.env.example)). Automatically supports `pro` (`pro-api.coingecko.com/api/v3/onchain` + `x-cg-pro-api-key`), `demo` (`x-cg-demo-api-key`), and zero-config `public` mode with SWR caching, in-flight deduplication, and paced rate-limit protection.

---

## Repository Structure

```text
.
├── ARCHITECTURE.md           # Full system architecture, equations, security & MWA model
├── PITCH_AND_DEMO.md         # Series-Seed VC thesis & 3-minute Superteam Earn demo script
├── dapp-store/config.yaml    # Solana Mobile dApp Store Publisher Manifest (Seeker Android 34)
├── packages/core/            # @sonde/core — Pure TypeScript Quant Microstructure Engine + Vitest suite
├── apps/api/                 # @sonde/api  — Hono Intelligence Gateway (CoinGecko + Solana RPC + Jupiter)
├── apps/mobile/              # @sonde/mobile — React 19 + Tailwind v4 + Capacitor 6 Android 34 Seeker App
└── scripts/verify-live.mjs   # Live E2E verification against real CoinGecko, Solana Mainnet RPC & Jupiter
```

---

## Quick Start

### 1. Install & Configure Environment
```bash
pnpm install
cp .env.example .env
# Optional: Add COINGECKO_API_KEY & COINGECKO_API_TIER=pro in .env for Pro throughput.
# Works immediately out-of-the-box in `public` mode with zero keys required.
```

### 2. Run Locally (Dev Mode OR Unified Single-Origin Production)
```bash
# Development (hot-reload API + Vite)
pnpm dev

# Production (1 single server serving BOTH Mobile Web SPA + /api/* on port 8787)
pnpm build
pnpm start
# Open http://localhost:8787
```

### 3. Build, Typecheck, 58 Automated Tests, Live E2E & Mainnet Forensic Study
```bash
pnpm build
pnpm typecheck
pnpm test
pnpm verify:live
pnpm scan:mainnet   # Scans 12 live Solana mainnet tokens -> REAL_SOLANA_FINDINGS.md
```

### 4. Build Native Solana Seeker Android APK (SDK 34)
```bash
pnpm android:sync
pnpm android:apk
# Output APK: apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Documentation
- [System Architecture & Quant Math Proofs](ARCHITECTURE.md)
- [Investor Thesis & 3-Minute Demo Script](PITCH_AND_DEMO.md)
- [Solana dApp Store Manifest](dapp-store/config.yaml)

---

*Data by CoinGecko API · Built for the Solana "Long Tail" Hackathon — Track Seeker Mobile Apps.*
