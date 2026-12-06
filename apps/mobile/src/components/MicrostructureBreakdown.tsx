import type { TokenMriReport } from '@sonde/core';
import { formatAgeHours, formatCompactUsd } from '../lib/format.js';

interface MicrostructureBreakdownProps {
  report: TokenMriReport;
}

function MetricTile({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'positive' | 'warning' | 'danger' | 'neutral';
}) {
  const valueColor =
    tone === 'positive'
      ? 'text-[#00D084]'
      : tone === 'warning'
        ? 'text-[#F59E0B]'
        : tone === 'danger'
          ? 'text-[#FF453A]'
          : 'text-[#FAFAFA]';

  return (
    <div className="rounded-xl bg-[#161619] px-3 py-2.5">
      <div className="text-[10px] text-[#8E8E93]">{label}</div>
      <div className={`mt-0.5 font-mono-num text-[13px] font-semibold ${valueColor}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[10px] text-[#98989F]">{sub}</div>}
    </div>
  );
}

export function MicrostructureBreakdown({ report }: MicrostructureBreakdownProps) {
  const { washIndex, forensics, liquidity, onChain, token } = report;
  const washColor =
    washIndex.washScore >= 68
      ? 'text-[#FF453A]'
      : washIndex.washScore >= 45
        ? 'text-[#F59E0B]'
        : 'text-[#00D084]';

  return (
    <div className="space-y-3">
      {/* Layer 1: Live Trade-Tape Forensics */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
              Trade-Tape Wash Forensics
            </div>
            <div className="mt-0.5 text-[11px] text-[#98989F]">
              {washIndex.sampleSize} live CoinGecko Onchain swaps
            </div>
          </div>
          <span className={`font-mono-num text-xs font-semibold ${washColor}`}>
            WBI {washIndex.washScore}/100
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <MetricTile
            label="Unique Wallets"
            value={`${(washIndex.uniqueTraderRatio * 100).toFixed(1)}%`}
            sub={`${washIndex.uniqueTraders} / ${washIndex.sampleSize} swaps`}
            tone={
              washIndex.uniqueTraderRatio >= 0.6
                ? 'positive'
                : washIndex.uniqueTraderRatio >= 0.35
                  ? 'warning'
                  : 'danger'
            }
          />
          <MetricTile
            label="Size Entropy"
            value={`${(washIndex.sizeEntropyNormalized * 100).toFixed(1)}%`}
            sub={washIndex.sizeEntropyNormalized >= 0.6 ? 'Organic spread' : 'Clustered sizes'}
            tone={
              washIndex.sizeEntropyNormalized >= 0.6
                ? 'positive'
                : washIndex.sizeEntropyNormalized >= 0.4
                  ? 'warning'
                  : 'danger'
            }
          />
          <MetricTile
            label="Ping-Pong Vol"
            value={`${(washIndex.pingPongVolumeShare * 100).toFixed(1)}%`}
            sub="Matched buy/sell loops"
            tone={
              washIndex.pingPongVolumeShare <= 0.2
                ? 'positive'
                : washIndex.pingPongVolumeShare <= 0.45
                  ? 'warning'
                  : 'danger'
            }
          />
          <MetricTile
            label="Burstiness / Anom"
            value={`${washIndex.burstinessIndex.toFixed(2)} / ${(washIndex.anomalousTradeRatio * 100).toFixed(1)}%`}
            sub="Inter-arrival B-index"
            tone={washIndex.anomalousTradeRatio > 0.08 ? 'danger' : 'neutral'}
          />
        </div>
      </div>

      {/* Layer 2: Direct Solana Mainnet RPC Custody */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
              On-Chain Custody &amp; Token-2022
            </div>
            <div className="mt-0.5 font-mono-num text-[10px] text-[#98989F]">
              {onChain.verified
                ? `Solana RPC Slot #${onChain.slot?.toLocaleString('en-US') ?? '—'}`
                : 'RPC verification unavailable'}
            </div>
          </div>
          <span className="font-mono-num text-[11px] font-medium uppercase text-[#8E8E93]">
            {forensics.tokenStandard}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <MetricTile
            label="Mint Authority"
            value={
              forensics.mintAuthorityActive === null
                ? 'Unknown'
                : forensics.mintAuthorityActive
                  ? 'Active'
                  : 'Revoked'
            }
            sub={forensics.mintAuthorityActive ? 'Supply dilutable' : 'Fixed supply'}
            tone={forensics.mintAuthorityActive ? 'danger' : 'positive'}
          />
          <MetricTile
            label="Freeze Authority"
            value={
              forensics.freezeAuthorityActive === null
                ? 'Unknown'
                : forensics.freezeAuthorityActive
                  ? 'Active'
                  : 'Revoked'
            }
            sub={forensics.freezeAuthorityActive ? 'Accounts freezable' : 'Non-freezable'}
            tone={forensics.freezeAuthorityActive ? 'danger' : 'positive'}
          />
          <MetricTile
            label="Token-2022 Hooks"
            value={
              forensics.hasPermanentDelegate
                ? 'Perm Delegate'
                : forensics.hasHiddenTransferFee
                  ? `${(forensics.transferFeeBps / 100).toFixed(2)}% Fee`
                  : 'None'
            }
            sub={
              onChain.token2022Extensions.rawExtensionNames.length > 0
                ? `${onChain.token2022Extensions.rawExtensionNames.length} ext inspected`
                : 'Standard transfer'
            }
            tone={
              forensics.hasPermanentDelegate || forensics.transferFeeBps >= 300
                ? 'danger'
                : forensics.hasHiddenTransferFee
                  ? 'warning'
                  : 'positive'
            }
          />
          <MetricTile
            label="Top-10 Holders"
            value={forensics.top10HolderPct !== null ? `${forensics.top10HolderPct.toFixed(1)}%` : '—'}
            sub={
              forensics.holdersCount !== null
                ? `${forensics.holdersCount.toLocaleString('en-US')} holders`
                : 'Count n/a'
            }
            tone={
              forensics.top10HolderPct === null
                ? 'neutral'
                : forensics.top10HolderPct >= 70
                  ? 'danger'
                  : forensics.top10HolderPct >= 45
                    ? 'warning'
                    : 'positive'
            }
          />
        </div>

        {token.top10HolderPct !== null && (
          <div className="mt-3">
            <div className="mb-1.5 flex justify-between text-[10px] text-[#98989F]">
              <span>Supply Concentration</span>
              <span className="font-mono-num text-[#8E8E93]">
                Top 10: {token.top10HolderPct.toFixed(1)}% · Rest: {(token.holdersRestPct ?? 0).toFixed(1)}%
              </span>
            </div>
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                style={{ width: `${Math.min(100, token.top10HolderPct)}%` }}
                className={
                  token.top10HolderPct >= 70
                    ? 'bg-[#FF453A]'
                    : token.top10HolderPct >= 45
                      ? 'bg-[#F59E0B]'
                      : 'bg-[#00D084]'
                }
              />
              {token.holders11To20Pct !== null && (
                <div
                  style={{ width: `${Math.min(100, token.holders11To20Pct)}%` }}
                  className="bg-white/35"
                />
              )}
              {token.holders21To40Pct !== null && (
                <div
                  style={{ width: `${Math.min(100, token.holders21To40Pct)}%` }}
                  className="bg-white/15"
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Layer 3: Liquidity Depth & HHI */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
              Liquidity Depth &amp; HHI
            </div>
            <div className="mt-0.5 text-[11px] text-[#98989F]">
              {liquidity.poolCount} Solana DEX pool(s)
            </div>
          </div>
          <span className="font-mono-num text-[11px] text-[#8E8E93]">
            Age {formatAgeHours(liquidity.poolAgeHours)}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <MetricTile
            label="Combined Reserves"
            value={
              liquidity.liquidityProvenance === 'jupiter-depth-inferred'
                ? 'Deep (Jupiter)'
                : formatCompactUsd(liquidity.totalLiquidityUsd)
            }
            sub={
              liquidity.liquidityProvenance === 'jupiter-depth-inferred'
                ? 'Inferred · <1% large RT'
                : liquidity.liquidityProvenance === 'unavailable'
                  ? 'Provenance unavailable'
                  : `Primary ${liquidity.primaryPoolSharePct.toFixed(0)}% · CoinGecko`
            }
            tone={
              liquidity.liquidityProvenance === 'jupiter-depth-inferred' ||
              liquidity.totalLiquidityUsd >= 200_000
                ? 'positive'
                : liquidity.totalLiquidityUsd >= 25_000
                  ? 'warning'
                  : 'danger'
            }
          />
          <MetricTile
            label="Amihud Illiquidity"
            value={
              liquidity.amihudBpsPer1kUsd !== null
                ? `${liquidity.amihudBpsPer1kUsd.toFixed(1)} bps/$1k`
                : '—'
            }
            sub="Median move per $1k"
            tone={
              liquidity.amihudBpsPer1kUsd === null
                ? 'neutral'
                : liquidity.amihudBpsPer1kUsd <= 15
                  ? 'positive'
                  : liquidity.amihudBpsPer1kUsd <= 45
                    ? 'warning'
                    : 'danger'
            }
          />
          <MetricTile
            label="Pool HHI"
            value={liquidity.poolConcentrationHhi.toFixed(2)}
            sub={liquidity.poolConcentrationHhi >= 0.9 ? 'Single-pool risk' : 'Multi-venue depth'}
            tone={liquidity.poolConcentrationHhi >= 0.92 ? 'warning' : 'neutral'}
          />
          <MetricTile
            label="24h Turnover"
            value={`${liquidity.turnoverRatio24h.toFixed(1)}×`}
            sub={`Vol ${formatCompactUsd(liquidity.volume24hUsd)}`}
            tone={liquidity.turnoverRatio24h >= 12 ? 'warning' : 'neutral'}
          />
        </div>
      </div>
    </div>
  );
}
