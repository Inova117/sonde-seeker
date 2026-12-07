import { useState } from 'react';
import type { ForensicsAnalysis, OnChainPreflightResult } from '@sonde/core';
import { CheckCircle2, ChevronDown, ChevronUp, Cpu, ShieldAlert } from 'lucide-react';

interface OnChainPreflightCardProps {
  preflight?: OnChainPreflightResult;
  forensics: ForensicsAnalysis;
}

const MODE_LABELS: Record<OnChainPreflightResult['mode'], string> = {
  jupiter_swap_simulation: 'Executable Jupiter Swap BPF Dry-Run',
  rpc_mint_preflight: 'Compute-Budget Account Probe Only (Not a Swap)',
  skipped_no_route: 'Skipped (No Swap Route)',
  rpc_unavailable: 'RPC Unavailable',
};

export function OnChainPreflightCard({ preflight, forensics }: OnChainPreflightCardProps) {
  const [logsExpanded, setLogsExpanded] = useState(false);

  if (!preflight) return null;

  const isFullSwap =
    preflight.isFullSwapSimulation ?? preflight.mode === 'jupiter_swap_simulation';
  const isRevert = preflight.executed && isFullSwap && Boolean(preflight.programError);
  const isSwapOk = preflight.executed && isFullSwap && !preflight.programError;
  const isProbeOnly = preflight.executed && !isFullSwap;

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          {isRevert ? (
            <ShieldAlert className="h-4 w-4 text-[#FF453A]" strokeWidth={1.75} />
          ) : isSwapOk ? (
            <CheckCircle2 className="h-4 w-4 text-[#00D084]" strokeWidth={1.75} />
          ) : (
            <Cpu className="h-4 w-4 text-[#F59E0B]" strokeWidth={1.75} />
          )}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#98989F]">
              On-Chain Preflight · simulateTransaction
            </div>
            <div className="mt-0.5 text-[12px] font-medium text-[#FAFAFA]">
              {MODE_LABELS[preflight.mode]}
            </div>
          </div>
        </div>

        <span
          className={`shrink-0 font-mono-num text-[10px] font-semibold uppercase ${
            isRevert
              ? 'text-[#FF453A]'
              : isSwapOk
                ? 'text-[#00D084]'
                : isProbeOnly
                  ? 'text-[#F59E0B]'
                  : 'text-[#98989F]'
          }`}
        >
          {isRevert ? 'SWAP REVERT' : isSwapOk ? 'SWAP SIM OK' : isProbeOnly ? 'PROBE ONLY' : 'DEGRADED'}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 font-mono-num">
        <div className="rounded-xl bg-[#161619] px-3 py-2">
          <div className="text-[10px] text-[#98989F]">RPC Slot</div>
          <div className="mt-0.5 text-xs font-semibold text-[#FAFAFA]">
            {preflight.rpcSlot ? `#${preflight.rpcSlot.toLocaleString('en-US')}` : '—'}
          </div>
        </div>

        <div className="rounded-xl bg-[#161619] px-3 py-2">
          <div className="text-[10px] text-[#98989F]">Compute</div>
          <div className="mt-0.5 text-xs font-semibold text-[#FAFAFA]">
            {preflight.unitsConsumed !== null
              ? `${preflight.unitsConsumed.toLocaleString('en-US')} CU`
              : '—'}
          </div>
        </div>

        <div className="rounded-xl bg-[#161619] px-3 py-2">
          <div className="text-[10px] text-[#98989F]">Binary TLV</div>
          <div
            className={`mt-0.5 text-xs font-semibold ${
              forensics.hasTransferHook || forensics.hasPermanentDelegate
                ? 'text-[#F59E0B]'
                : forensics.tlvVerified
                  ? 'text-[#00D084]'
                  : 'text-[#98989F]'
            }`}
          >
            {forensics.tokenStandard === 'token-2022'
              ? forensics.tlvVerified
                ? 'T22 Decoded'
                : 'Token-2022'
              : forensics.tlvVerified
                ? 'SPL 82B'
                : 'Unverified'}
          </div>
        </div>
      </div>

      {preflight.programError && (
        <div className="mt-2.5 rounded-xl bg-[#FF453A]/12 px-3 py-2 font-mono-num text-[11px] text-[#FF8A80]">
          <strong className="text-[#FF453A]">BPF Error:</strong> {preflight.programError}
        </div>
      )}

      {preflight.logsSample.length > 0 && (
        <div className="mt-2.5 border-t border-white/[0.06] pt-2.5">
          <button
            type="button"
            onClick={() => setLogsExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between text-[11px] font-medium text-[#98989F] hover:text-[#FAFAFA]"
          >
            <span>Validator BPF Logs ({preflight.logsSample.length} lines)</span>
            {logsExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>

          {logsExpanded && (
            <pre className="mt-2 max-h-40 overflow-x-auto overflow-y-auto rounded-xl bg-black p-2.5 font-mono-num text-[10px] leading-relaxed text-[#98989F]">
              {preflight.logsSample.join('\n')}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
