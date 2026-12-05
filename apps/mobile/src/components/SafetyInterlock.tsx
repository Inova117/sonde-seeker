import { useRef, useState } from 'react';
import { AlertTriangle, Fingerprint } from 'lucide-react';
import { triggerHaptic } from '../lib/seeker.js';

interface SafetyInterlockProps {
  survivalScore: number;
  armed: boolean;
  onArmed: () => void;
}

/**
 * Biometric-inspired 1.2s Hold-to-Arm haptic interlock preventing accidental
 * impulse swaps on high-friction or hazardous Solana long-tail tokens.
 */
export function SafetyInterlock({ survivalScore, armed, onArmed }: SafetyInterlockProps) {
  const [holdProgress, setHoldProgress] = useState(0);
  const timerRef = useRef<number | null>(null);

  if (armed) return null;

  const startHold = () => {
    void triggerHaptic('medium');
    const startedAt = Date.now();
    const duration = 1200;
    timerRef.current = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - startedAt) / duration) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        if (timerRef.current) window.clearInterval(timerRef.current);
        timerRef.current = null;
        void triggerHaptic('warning');
        onArmed();
      }
    }, 30);
  };

  const cancelHold = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setHoldProgress(0);
  };

  return (
    <div className="mt-3 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F59E0B]">
        <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
        Safety Interlock Engaged (MRI {survivalScore}/100)
      </div>
      <p className="mt-1 text-[11px] text-[#E4E4E7]">
        Hold for 1.2s to acknowledge elevated round-trip friction or custody hazards.
      </p>
      <button
        type="button"
        onMouseDown={startHold}
        onMouseUp={cancelHold}
        onMouseLeave={cancelHold}
        onTouchStart={startHold}
        onTouchEnd={cancelHold}
        className="relative mt-2.5 w-full overflow-hidden rounded-full border border-[#F59E0B]/40 bg-[#161619] py-2.5 text-xs font-semibold text-[#F59E0B] select-none"
      >
        <div
          style={{ width: `${holdProgress}%` }}
          className="absolute inset-y-0 left-0 bg-[#F59E0B]/25 transition-[width] duration-75"
        />
        <span className="relative inline-flex items-center gap-1.5">
          <Fingerprint className="h-4 w-4" strokeWidth={1.75} />
          Hold to Override Safety Guard
        </span>
      </button>
    </div>
  );
}
