/**
 * OpenAPI 3.1.0 machine-readable contract for SONDE Solana Microstructure MRI & Guardrail API.
 * Served at GET /api/openapi.json.
 */
export function buildOpenApiSpec(): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'SONDE — Solana Long-Tail Microstructure MRI & Safe-Exit API',
      version: '2.3.0',
      description:
        '3-layer Solana risk forensics combining CoinGecko Onchain API, direct Solana Mainnet RPC binary Token-2022 TLV decoding + simulateTransaction preflight, and live Jupiter dual-leg exit depth curves. Data by CoinGecko API.',
      contact: { name: 'SONDE Seeker Team' },
    },
    servers: [{ url: '/', description: 'Unified SONDE API & Mobile Terminal Origin' }],
    tags: [
      { name: 'System', description: 'Health, readiness, cache observability & OpenAPI' },
      { name: 'Radar', description: 'Live Solana long-tail discovery & empirical benchmark' },
      { name: 'MRI', description: '3-layer Token MRI, history drift & Jupiter quotes' },
      { name: 'Wallet', description: 'Wallet Portfolio Real Liquid Exit Haircut Scanner' },
      { name: 'Guardrail', description: 'B2B / AI-Agent pre-trade ALLOW/WARN/BLOCK policy engine' },
      { name: 'Sentinel', description: 'SQLite WAL watchlist, FTS5 search & live SSE drift stream' },
    ],
    paths: {
      '/api/health': {
        get: {
          tags: ['System'],
          summary: 'Liveness & telemetry probe including Solana slot, SQLite WAL stats & circuit breakers',
          responses: { '200': { description: 'Service healthy (includes Data by CoinGecko API attribution)' } },
        },
      },
      '/api/ready': {
        get: {
          tags: ['System'],
          summary: 'Readiness probe with SQLite WAL ping, schema migration version & bounded LRU cache metrics',
          responses: {
            '200': { description: 'Ready to accept traffic' },
            '503': { description: 'Shutting down or SQLite unavailable' },
          },
        },
      },
      '/api/openapi.json': {
        get: {
          tags: ['System'],
          summary: 'OpenAPI 3.1.0 JSON specification',
          responses: { '200': { description: 'OpenAPI 3.1 document' } },
        },
      },
      '/api/radar': {
        get: {
          tags: ['Radar'],
          summary: 'Live Solana long-tail radar (trending, new pools, deepest liquidity) with stale SQLite fallback',
          parameters: [
            {
              name: 'tab',
              in: 'query',
              schema: { type: 'string', enum: ['trending', 'new', 'liquid'], default: 'trending' },
            },
          ],
          responses: { '200': { description: 'RadarResponse with Data by CoinGecko API attribution' } },
        },
      },
      '/api/search': {
        get: {
          tags: ['Radar'],
          summary: 'Search Solana pools by symbol, name, or mint address',
          parameters: [{ name: 'q', in: 'query', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Matching Solana pool summaries' } },
        },
      },
      '/api/benchmark/mainnet': {
        get: {
          tags: ['Radar'],
          summary: 'Live 50-mint Solana Mainnet empirical calibration dataset & Precision/Recall telemetry',
          responses: {
            '200': { description: 'MainnetBacktestReport JSON' },
            '404': { description: 'Backtest artifact not generated yet' },
          },
        },
      },
      '/api/mri/{mint}': {
        get: {
          tags: ['MRI'],
          summary: 'Full 3-layer Token MRI with binary TLV, simulateTransaction preflight, liquidityProvenance & SHA-256 receipt',
          parameters: [
            { name: 'mint', in: 'path', required: true, schema: { type: 'string' } },
            {
              name: 'timeframe',
              in: 'query',
              schema: { type: 'string', enum: ['5m', '15m', '1h'], default: '15m' },
            },
          ],
          responses: {
            '200': { description: 'TokenMriReport with onChainPreflight and stale flag' },
            '400': { description: 'Invalid Solana Base58 mint' },
          },
        },
      },
      '/api/mri/{mint}/history': {
        get: {
          tags: ['MRI'],
          summary: 'Chronological SQLite MRI snapshots & historical drift alerts for a mint',
          parameters: [
            { name: 'mint', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
          ],
          responses: { '200': { description: 'MriHistoryResponse' } },
        },
      },
      '/api/quote/roundtrip': {
        get: {
          tags: ['MRI'],
          summary: 'Live dual-leg Jupiter round-trip friction probe for a specific SOL size',
          parameters: [
            { name: 'mint', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'sizeSol', in: 'query', required: true, schema: { type: 'number', minimum: 0.01, maximum: 1000 } },
            { name: 'slippageBps', in: 'query', schema: { type: 'integer', default: 150 } },
          ],
          responses: { '200': { description: 'SingleRoundTripResponse' } },
        },
      },
      '/api/swap/prepare': {
        post: {
          tags: ['MRI'],
          summary: 'Build unsigned Jupiter VersionedTransaction (base64) for MWA 2.0 / Seeker Seed Vault signing',
          responses: { '200': { description: 'Unsigned transaction ready for MWA signing' } },
        },
      },
      '/api/wallet/{address}/mri': {
        get: {
          tags: ['Wallet'],
          summary: 'Paper Value vs Real Liquid Exit Value across all SPL & Token-2022 balances',
          parameters: [{ name: 'address', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'WalletPortfolioMriReport' } },
        },
      },
      '/api/guardrail/evaluate': {
        post: {
          tags: ['Guardrail'],
          summary: 'Deterministic ALLOW / WARN / BLOCK pre-trade guardrail policy evaluation with SHA-256 receipt',
          responses: { '200': { description: 'GuardrailEvaluationResult' } },
        },
      },
      '/api/agent-manifest.json': {
        get: {
          tags: ['Guardrail'],
          summary: 'Machine-readable AI-Agent / Solana Actions discovery manifest',
          responses: { '200': { description: 'Agent manifest JSON' } },
        },
      },
      '/api/watchlist': {
        get: {
          tags: ['Sentinel'],
          summary: 'List SQLite-persisted Sentinel watchlist entries',
          responses: { '200': { description: 'Persisted watchlist items' } },
        },
        post: {
          tags: ['Sentinel'],
          summary: 'Upsert a guarded token mint and alert thresholds',
          responses: { '201': { description: 'Watchlist entry saved' } },
        },
      },
      '/api/watchlist/{mint}': {
        delete: {
          tags: ['Sentinel'],
          summary: 'Remove a mint from the Sentinel watchlist',
          parameters: [{ name: 'mint', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Deletion confirmation' } },
        },
      },
      '/api/sentinel/alerts': {
        get: {
          tags: ['Sentinel'],
          summary: 'Query persisted historical drift & anomaly alerts',
          responses: { '200': { description: 'Array of SentinelAnomalyAlert' } },
        },
      },
      '/api/sentinel/search': {
        get: {
          tags: ['Sentinel'],
          summary: 'Full-text SQLite FTS5 instant search across historical MRI snapshots and anomaly alerts',
          parameters: [
            { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50 } },
          ],
          responses: { '200': { description: 'FTS5 search matches' } },
        },
      },
      '/api/sentinel/stream': {
        get: {
          tags: ['Sentinel'],
          summary: 'Live Server-Sent Events (SSE) stream of MRI snapshots and drift alerts',
          responses: { '200': { description: 'text/event-stream live alert feed' } },
        },
      },
    },
  };
}
