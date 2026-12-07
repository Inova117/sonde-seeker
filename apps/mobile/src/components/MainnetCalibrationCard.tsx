import { useEffect, useState } from 'react';
import type { MainnetBacktestReport } from '@sonde/core';
import { BarChart3 } from 'lucide-react';
import { api } from '../lib/api.js';
import { AttributionBadge } from './AttributionBadge.js';

export function MainnetCalibrationCard() {
  const [data, setData] = useState<MainnetBacktestReport | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getMainnetBenchmark()
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        // Optional empirical calibration artifact
      });
    return () => {
      active = false;
    };
  }, []);

  if (!data) return null;

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#00D084]" strokeWidth={1.75} />
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#98989F]">
              Mainnet Empirical Calibration
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] text-[#FAFAFA]">
              N={data.totalMintsEvaluated} real Solana mints · Slot #
              {data.solanaSlotRange.max?.toLocaleString('en-US') ?? 'Live'}
            </div>
          </div>
        </div>
        <span className="font-mono-num text-[11px] font-semibold text-[#00D084]">
          Δ +{data.medianSeparationPts.toFixed(0)} pts
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 font-mono-num">
        <div className="rounded-xl bg-[#161619] px-3 py-2">
          <div className="text-[10px] text-[#98989F]">Blue-Chips (A)</div>
          <div className="mt-0.5 text-xs font-semibold text-[#00D084]">
            Med {data.groupA.medianScore}
          </div>
          <div className="text-[10px] text-[#98989F]">{data.groupA.count} mints</div>
        </div>

        <div className="rounded-xl bg-[#161619] px-3 py-2">
          <div className="text-[10px] text-[#98989F]">Long-Tail (B)</div>
          <div className="mt-0.5 text-xs font-semibold text-[#F59E0B]">
            Med {data.groupB.medianScore}
          </div>
          <div className="text-[10px] text-[#98989F]">{data.groupB.count} mints</div>
        </div>

        <div className="rounded-xl bg-[#161619] px-3 py-2">
          <div className="text-[10px] text-[#98989F]">Ext Recall</div>
          <div className="mt-0.5 text-xs font-semibold text-[#FAFAFA]">
            {data.classificationMetrics.recallPct}%
          </div>
          <div className="text-[10px] text-[#98989F]">
            F1 {data.classificationMetrics.f1Pct}% · P {data.classificationMetrics.precisionPct}%
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 font-mono-num text-[10px] text-[#98989F]">
        <span>
          Swap Sim {data.detectionRates.executableSwapSimCount ?? data.detectionRates.preflightSimulatedCount}/{data.totalMintsEvaluated} · Probe{' '}
          {data.detectionRates.accountLoadProbeOnlyCount ?? 0} · T22{' '}
          {data.detectionRates.token2022DetectedCount}
        </span>
        <AttributionBadge compact />
      </div>
    </div>
  );
}
