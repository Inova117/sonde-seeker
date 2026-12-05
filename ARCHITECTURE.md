# SONDE — System Architecture & Mathematical Specification

> **Data by CoinGecko API** · Direct Solana Mainnet-Beta JSON-RPC · Jupiter Swap v1 · Solana Mobile Stack (MWA 2.0 & Capacitor Android 34)

## 1. Architectural Thesis

Most Solana mobile trading interfaces show retail users **surface metrics** (price, 24h volume, headline TVL) that are trivial to spoof on long-tail tokens. A pool advertising $250k TVL and $1.2M daily volume can still trap a mobile buyer via:
- Concentrated liquidity cliffs (CLMM/DLMM ticks empty below spot)
- Asymmetric sell friction / honeypot hooks / Token-2022 hidden transfer fees
- Wash-trading rings recycling fixed-size swaps across 3–5 wallets
- Active `mintAuthority`, `freezeAuthority`, or Token-2022 `permanentDelegate` seizure powers

**SONDE** fuses three independent truth layers in under 2 seconds into a single thumb-first Solana Seeker mobile terminal:

```mermaid
flowchart TD
    Seeker["Solana Seeker Mobile App\n(@sonde/mobile · React 19 + Capacitor 6 Android 34)\nQR Scanner · Haptic Interlock · MWA 2.0 / Seed Vault"]
    Gateway["SONDE Intelligence Gateway\n(@sonde/api · Hono + SWR Cache + Token-Bucket Limiter)"]
    Core["Quantitative Microstructure Engine\n(@sonde/core · Pure TypeScript · Zero Black Boxes)"]

    CG["CoinGecko API\n(Pro /v3/onchain or Public GeckoTerminal v2 + v3 /simple/price)\nTrending/New Pools · Token Info · OHLCV · 300-Swap Tape"]
    RPC["Solana Mainnet-Beta RPC\ngetAccountInfo(jsonParsed) · getSlot\nSPL vs Token-2022 Extensions · Mint/Freeze Auth"]
    Jup["Jupiter Swap v1\n4-Tier Dual-Leg Probes (0.25 / 1 / 5 / 25 SOL)\nUnsigned VersionedTransaction Builder"]

    Seeker <--> Gateway
    Gateway --> CG
    Gateway --> RPC
    Gateway --> Jup
    Gateway --> Core
    Core --> Gateway
    Seeker -.->|"Direct Local Signing\n(Non-Custodial)"| MWA["Seeker Seed Vault / MWA 2.0"]
```

---

## 2. Three-Layer Verification Engine (`@sonde/core`)

Every single metric in SONDE is computed deterministically over live market and on-chain data—zero fabricated scores, zero opaque third-party black boxes.

### Layer 1: Live Trade-Tape Wash & Bot Churn Forensics (`washIndex.ts`)
Operates directly on CoinGecko Onchain `/networks/solana/pools/{pool}/trades` (up to 300 recent swaps):

1. **Normalized Trade-Size Shannon Entropy ($H_{\text{norm}} \in [0,1]$)**:
   Trades are mapped to 12 logarithmic USD buckets ($<\$10$ through $>\$25\text{k}$):
   $$H_{\text{norm}} = -\frac{1}{\log_2(12)} \sum_{k=1}^{12} p_k \log_2(p_k)$$
   Organic markets exhibit dispersed sizing ($H_{\text{norm}} \gtrsim 0.65$); volume bots cluster tightly into repetitive fixed buckets ($H_{\text{norm}} \to 0$).
2. **Unique Trader Ratio ($U = N_{\text{unique}} / N_{\text{trades}}$)**:
   Flags concentrated wallet swarms recycling swaps.
3. **Ping-Pong Volume Share ($P_{\text{vol}}$)**:
   Identifies addresses executing both buys and sells inside the same tape window with symmetry $\frac{\min(B_w, S_w)}{\max(B_w, S_w)} \ge 0.72$, summing their share of total sampled volume.
4. **Inter-Arrival Burstiness Index ($B = \frac{\sigma_{\Delta t} - \mu_{\Delta t}}{\sigma_{\Delta t} + \mu_{\Delta t}} \in [-1, 1]$)** & **CoinGecko Anomalous Trade Ratio**.

Combined transparently into **Wash-Bot Index (`WBI` 0–100)**.

### Layer 2: Liquidity Microstructure & Dual-Source On-Chain Custody (`liquidity.ts`, `forensics.ts`)
- **Parkinson High-Low Range Volatility**:
  $$\sigma_P = \sqrt{\frac{1}{4 N \ln 2} \sum_{i=1}^{N} \left(\ln \frac{H_i}{L_i}\right)^2}$$
  Computed directly over CoinGecko Onchain OHLCV candles (`5m`, `15m`, `1h`). Captures intra-candle wicks and thin-book fragility far better than close-to-close variance.
- **Amihud Illiquidity Ratio ($\text{bps per }\$1\text{k}$)**:
  $$\text{ILLIQ} = \text{median}_i \left( \frac{|C_i - O_i| / O_i}{\text{VolUSD}_i} \times 10^7 \right)$$
- **Multi-Pool Fragmentation (Herfindahl-Hirschman Index)**:
  $$\text{HHI} = \sum_{j=1}^{M} \left(\frac{L_j}{\sum_k L_k}\right)^2$$
- **Direct Solana Mainnet RPC Mint Inspection**:
  Calls `getAccountInfo(mint, { encoding: 'jsonParsed' })` directly on Solana Mainnet to verify:
  - Program owner: `SPL Token` vs **`Token-2022` (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`)**
  - Exact Token-2022 extensions: `transferFeeConfig` (exact bps tax), `permanentDelegate` (issuer seizure capability), `nonTransferable` (soulbound lock), `defaultAccountState` (`frozen`)
  - Live `mintAuthority` and `freezeAuthority` status, **cross-checked against CoinGecko `/tokens/{mint}/info`** to expose stale indexer discrepancies!

### Layer 3: "Exit-Before-You-Enter" Empirical Round-Trip Curve (`roundTrip.ts`)
Before a Seeker user signs any swap, SONDE runs parallel live Jupiter Swap v1 dual-leg simulations across **4 sizes (`0.25`, `1`, `5`, `25` SOL)**:
1. Quote Leg A: $\text{SOL}_{\text{in}} \rightarrow \text{Token}_{\text{out}}$
2. Quote Leg B: $\text{Token}_{\text{out}} \rightarrow \text{SOL}_{\text{returned}}$
3. Empirical Round-Trip Friction:
   $$\text{RT\_Loss}(\%) = \max\left(0, \left(1 - \frac{\text{SOL}_{\text{returned}}}{\text{SOL}_{\text{in}}}\right) \times 100\right)$$
4. **Piecewise-Linear Max Safe Size Interpolation**: Computes exact SOL size caps keeping round-trip loss $\le 2\%$ and $\le 5\%$.
5. **Honeypot & Asymmetric Exit Trap Detection**: If Leg A succeeds while Leg B fails or loses $\ge 85\%$, SONDE triggers a **Hard Circuit Breaker** and blocks swap execution in the mobile UI.

### Auditable 0–100 SONDE Survival Index (`safetyScore.ts`)
| Pillar | Weight | Inputs |
|---|---|---|
| **Execution Exitability** | 35% | 1 SOL empirical round-trip loss, sellability, buy/sell asymmetry |
| **On-Chain Custody & Holders** | 25% | Mint/Freeze authority, Token-2022 extensions, Top-10 holder share, RPC cross-check |
| **Microstructure Authenticity** | 25% | Live trade-tape Wash-Bot Index (`100 - WBI`) |
| **Liquidity & Depth** | 15% | Combined multi-pool USD reserves, Amihud bps/$1k, pool age |

**Hard Circuit Breakers**: Unsellable honeypots (`<= 10`), Non-Transferable mints (`<= 12`), and Token-2022 Permanent Delegate (`<= 15`) hard-cap the overall score to `CRITICAL` regardless of volume or market cap.

---

## 3. API Key Security, Caching & Rate-Limit Resilience (`@sonde/api`)

- **Zero Client-Side Secrets**: All CoinGecko API keys live strictly on the server via `.env` (never bundled into Capacitor/Vite frontend assets, never committed to git).
- **Automatic Tier Adaptation**:
  - `COINGECKO_API_TIER=pro` + `COINGECKO_API_KEY`: Uses `https://pro-api.coingecko.com/api/v3/onchain` (`x-cg-pro-api-key`) with 180 req/min limiter.
  - `COINGECKO_API_TIER=demo` + `COINGECKO_API_KEY`: Uses CoinGecko Demo v3 (`x-cg-demo-api-key`) + public Onchain.
  - `COINGECKO_API_TIER=public` (zero-config default): Uses CoinGecko public Onchain (GeckoTerminal v2) & v3 public endpoints with strict 26 req/min sliding-window limiter.
- **SWR Cache + In-Flight Promise Coalescing (`SwrCache`)**: Concurrent mobile requests for the same trending pool or token coalesce into a single upstream CoinGecko call, serving stale data instantly while revalidating asynchronously.

---

## 4. V2 Persistence, Drift Engine, Wallet MRI & B2B Agent Guardrail Oracle

- **SQLite WAL Persistence (`apps/api/src/db/store.ts`)**: Uses Node's native `node:sqlite` (`DatabaseSync`, `PRAGMA journal_mode = WAL`) to persist `mri_snapshots`, `watchlist_entries`, and `anomaly_alerts`. Every MRI scan computes real historical deltas (`computeMriDrift`) for `SCORE_DROP`, `LIQUIDITY_DRAIN`, `WASH_SPIKE`, `EXIT_FRICTION_SPIKE`, and `AUTHORITY_CHANGE`, streaming live notifications over **Server-Sent Events (`GET /api/sentinel/stream`)**.
- **Wallet Portfolio Liquid Exit MRI (`GET /api/wallet/:address/mri`)**: Combines Solana Mainnet RPC `getBalance` + `getTokenAccountsByOwner` (both SPL Token & Token-2022 programs) with CoinGecko batch pricing (`/networks/solana/tokens/multi/{mints}`) and full-balance Jupiter v1 exit quotes to quantify **Paper Value USD vs Real Liquid Exit Value USD**, **Exit Haircut %**, and **Trapped Toxic Value**.
- **B2B / Autonomous Agent Pre-Trade Guardrail (`POST /api/guardrail/evaluate` + `GET /api/agent-manifest.json`)**: Evaluates configurable risk policies (`minSafetyScore`, `maxFrictionBps`, `maxWashScore`, `blockToken2022PermanentDelegate`, `blockActiveMintAuthority`, `blockActiveFreezeAuthority`) and returns a deterministic `ALLOW / WARN / BLOCK` verdict signed with a **SHA-256 cryptographic receipt**.

---

## 5. Non-Custodial Seeker Signing & Hardware Integration (`@sonde/mobile`)

- **Mobile Wallet Adapter 2.0 (`mwa.ts`)**: Uses `@solana-mobile/mobile-wallet-adapter-protocol-web3js` (`transact`) to request authorization (`solana:mainnet`) and invoke biometric `signAndSendTransactions` on Seeker Seed Vault. Private keys never leave the device's secure element.
- **Server Never Signs**: `/api/swap/prepare` only builds an **unsigned** Jupiter `VersionedTransaction` (base64) for the user's public key.
- **Haptic Safety Interlock**: If `survival.score < 55` or `roundTripLossPct > 5%`, the swap button locks behind a 1.2-second press-and-hold haptic override (`@capacitor/haptics`). If the token is an unsellable honeypot, execution is hard-blocked.
- **Universal Camera QR MRI (`QrScannerSheet.tsx`)**: Dual-engine scanner using hardware `BarcodeDetector` when present + universal offscreen `<canvas>` **`jsQR`** decoding across 100% of Android WebViews and browsers.
- **Shareable SHA-256 Proof Cards (`MriProofCardModal.tsx`)**: Exports high-DPI PNG/SVG proof cards embedding the deterministic SHA-256 snapshot receipt, Solana Slot #, and *"Data by CoinGecko API"*.
- **Android 34 Native Packaging**: Built with Capacitor 6 (`app.sonde.seeker`, `targetSdk 34`) and ships with a complete Solana Mobile dApp Store Publisher Manifest ([apps/mobile/dapp-store/config.yaml](apps/mobile/dapp-store/config.yaml)).
