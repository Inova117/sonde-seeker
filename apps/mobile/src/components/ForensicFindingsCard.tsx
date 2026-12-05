import type { RiskFlag } from '@sonde/core';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';

interface ForensicFindingsCardProps {
  flags: RiskFlag[];
}

export function ForensicFindingsCard({ flags }: ForensicFindingsCardProps) {
  if (flags.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#0E0E10]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
          Forensic Findings
        </span>
        <span className="font-mono-num text-[11px] text-[#98989F]">{flags.length} checks</span>
      </div>

      <div className="divide-y divide-white/[0.06]">
        {flags.map((flag) => (
          <div key={flag.id} className="flex items-start gap-3 px-4 py-3">
            {flag.severity === 'critical' ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF453A]" strokeWidth={1.75} />
            ) : flag.severity === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" strokeWidth={1.75} />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#00D084]" strokeWidth={1.75} />
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-medium text-[#FAFAFA]">{flag.title}</span>
                {flag.metricValue && (
                  <span
                    className={`shrink-0 font-mono-num text-[11px] font-semibold ${
                      flag.severity === 'critical'
                        ? 'text-[#FF453A]'
                        : flag.severity === 'warning'
                          ? 'text-[#F59E0B]'
                          : 'text-[#00D084]'
                    }`}
                  >
                    {flag.metricValue}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#8E8E93]">{flag.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
