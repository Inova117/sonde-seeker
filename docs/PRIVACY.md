# SONDE Privacy Policy

*Last updated: 2026-12-07*

SONDE is a non-custodial Solana Seeker mobile analytics and transaction-preflight application.

## 1. Zero Private Key Custody
SONDE never generates, requests, stores, or transmits wallet seed phrases or private keys. All transaction signatures are delegated exclusively to your installed Solana Mobile Wallet Adapter (MWA 2.0) provider (such as Seeker Seed Vault, Phantom, or Solflare).

## 2. Local-Only Watchlist & Telemetry
- Watchlist mints, position-size thresholds, and Sentinel alert states are stored locally on your device via Android `SharedPreferences` (`SentinelWatchlistStore`).
- SONDE does not operate third-party advertising SDKs, behavioral analytics trackers, or cross-app telemetry.

## 3. On-Chain & Market API Queries
When you scan a token mint, inspect a wallet address, or prepare a swap, SONDE queries public blockchain and market endpoints directly from your device (or via your optional self-hosted `SONDE_API_BASE` gateway):
- Solana Mainnet-Beta JSON-RPC (`getAccountInfo`, `getEpochInfo`, `getBalance`, `getTokenAccountsByOwner`, `simulateTransaction`)
- Jupiter Swap v1 API (`/quote`, `/swap`)
- CoinGecko Onchain API (`Data by CoinGecko API`)

These endpoints receive standard network metadata (such as your IP address and requested public mint/wallet addresses) governed by their respective privacy policies.

## 4. Contact
For privacy inquiries, open an issue or pull request in the SONDE source repository or contact `security@sonde-seeker.org`.
