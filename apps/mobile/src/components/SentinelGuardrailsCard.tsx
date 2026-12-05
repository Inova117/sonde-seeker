import { Vibrate } from 'lucide-react';
import type { SentinelThresholds } from '../lib/seeker.js';

interface SentinelGuardrailsCardProps {
  thresholds: SentinelThresholds;
  onThresholdsChange: (next: SentinelThresholds) => void;
  onTestHaptic: () => void;
  onTestAlert: () => void;
}

export function SentinelGuardrailsCard({
  thresholds,
  onThresholdsChange,
  onTestHaptic,
  onTestAlert,
}: SentinelGuardrailsCardProps) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
          Alert Guardrails
        </span>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={onTestHaptic}
            className="inline-flex items-center gap-1 rounded-full bg-[#161619] px-2.5 py-1 text-[10px] font-medium text-[#FAFAFA] hover:bg-white/[0.12]"
          >
            <Vibrate className="h-3 w-3" strokeWidth={1.75} /> Haptic
          </button>
          <button
            type="button"
            onClick={onTestAlert}
            className="rounded-full bg-[#161619] px-2.5 py-1 text-[10px] font-medium text-[#FAFAFA] hover:bg-white/[0.12]"
          >
            Test Alert
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        <label className="block">
          <div className="flex justify-between text-xs">
            <span className="text-[#8E8E93]">Min Survival Score</span>
            <span className="font-mono-num font-semibold text-[#FAFAFA]">
              {thresholds.minSurvivalScore} / 100
            </span>
          </div>
          <input
            type="range"
            min={20}
            max={85}
            step={5}
            value={thresholds.minSurvivalScore}
            onChange={(e) =>
              onThresholdsChange({ ...thresholds, minSurvivalScore: Number(e.target.value) })
            }
            className="mt-2 w-full accent-[#00D084]"
          />
        </label>

        <label className="block">
          <div className="flex justify-between text-xs">
            <span className="text-[#8E8E93]">Max 1 SOL Exit Loss</span>
            <span className="font-mono-num font-semibold text-[#FAFAFA]">
              {thresholds.maxRoundTripLossPct.toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={15}
            step={0.5}
            value={thresholds.maxRoundTripLossPct}
            onChange={(e) =>
              onThresholdsChange({ ...thresholds, maxRoundTripLossPct: Number(e.target.value) })
            }
            className="mt-2 w-full accent-[#00D084]"
          />
        </label>
      </div>
    </div>
  );
}
