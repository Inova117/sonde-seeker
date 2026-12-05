import type {
  GuardrailDecision,
  GuardrailPolicy,
  GuardrailViolation,
  TokenMriReport,
} from '../types.js';

export const DEFAULT_GUARDRAIL_POLICY: GuardrailPolicy = {
  minSafetyScore: 60,
  maxFrictionBps: 500, // 5.0% max round-trip friction
  maxWashScore: 65,
  blockToken2022PermanentDelegate: true,
  blockActiveMintAuthority: false,
  blockActiveFreezeAuthority: false,
};

/**
 * Estimates round-trip friction in basis points for an arbitrary `tradeSizeSol`
 * by interpolating across the empirical Jupiter round-trip probe points.
 */
export function estimateFrictionBpsForSize(report: TokenMriReport, tradeSizeSol: number): number | null {
  const pts = report.roundTrip.points
    .filter((p) => p.sellSuccess && p.roundTripLossPct !== null)
    .sort((a, b) => a.sizeSol - b.sizeSol);

  if (pts.length === 0) return null;

  const first = pts[0]!;
  if (tradeSizeSol <= first.sizeSol) {
    return Math.round(first.roundTripLossPct! * 100);
  }

  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1]!;
    const curr = pts[i]!;
    if (tradeSizeSol <= curr.sizeSol) {
      const span = curr.sizeSol - prev.sizeSol;
      const ratio = span > 0 ? (tradeSizeSol - prev.sizeSol) / span : 0;
      const pct = prev.roundTripLossPct! + ratio * (curr.roundTripLossPct! - prev.roundTripLossPct!);
      return Math.round(pct * 100);
    }
  }

  // Extrapolate conservatively beyond largest probe
  const last = pts[pts.length - 1]!;
  const scale = last.sizeSol > 0 ? tradeSizeSol / last.sizeSol : 1;
  return Math.min(10_000, Math.round(last.roundTripLossPct! * 100 * Math.sqrt(scale)));
}

/**
 * Deterministic B2B & Autonomous AI-Agent Pre-Trade Guardrail Engine.
 * Evaluates a live TokenMriReport against a caller-supplied policy to emit
 * an auditable ALLOW / WARN / BLOCK decision before any Solana transaction is signed.
 */
export function evaluateGuardrailPolicy(
  report: TokenMriReport,
  tradeSizeSol: number,
  policyOverrides: Partial<GuardrailPolicy> = {}
): {
  decision: GuardrailDecision;
  policy: GuardrailPolicy;
  estimatedFrictionBps: number | null;
  violations: GuardrailViolation[];
} {
  const policy: GuardrailPolicy = { ...DEFAULT_GUARDRAIL_POLICY, ...policyOverrides };
  const violations: GuardrailViolation[] = [];

  // Hard universal blocks: unsellable honeypot or non-transferable Token-2022
  if (report.roundTrip.isUnsellableTrap) {
    violations.push({
      rule: 'UNSELLABLE_HONEYPOT',
      severity: 'block',
      message: 'Live Jupiter round-trip probe confirmed token cannot be sold back to SOL cleanly.',
      measured: 'UNSELLABLE',
      threshold: 'TWO_WAY_EXIT_REQUIRED',
    });
  }

  if (report.forensics.isNonTransferable) {
    violations.push({
      rule: 'TOKEN2022_NON_TRANSFERABLE',
      severity: 'block',
      message: 'Token-2022 mint carries Non-Transferable (soulbound) extension.',
      measured: 'NON_TRANSFERABLE',
      threshold: 'TRANSFERABLE',
    });
  }

  if (policy.blockToken2022PermanentDelegate && report.forensics.hasPermanentDelegate) {
    violations.push({
      rule: 'TOKEN2022_PERMANENT_DELEGATE',
      severity: 'block',
      message: 'Token-2022 Permanent Delegate can seize or burn holder balances without consent.',
      measured: 'ACTIVE',
      threshold: 'BLOCKED_BY_POLICY',
    });
  }

  if (report.forensics.defaultAccountStateFrozen) {
    violations.push({
      rule: 'TOKEN2022_DEFAULT_FROZEN',
      severity: 'block',
      message: 'Token-2022 Default Account State is frozen.',
      measured: 'FROZEN',
      threshold: 'INITIALIZED',
    });
  }

  if (policy.blockActiveMintAuthority && report.forensics.mintAuthorityActive === true) {
    violations.push({
      rule: 'ACTIVE_MINT_AUTHORITY',
      severity: 'block',
      message: 'Solana RPC confirms mint authority is not revoked.',
      measured: 'ACTIVE',
      threshold: 'REVOKED',
    });
  } else if (report.forensics.mintAuthorityActive === true) {
    violations.push({
      rule: 'ACTIVE_MINT_AUTHORITY',
      severity: 'warn',
      message: 'Mint authority remains active (supply can be inflated).',
      measured: 'ACTIVE',
      threshold: 'REVOKED_RECOMMENDED',
    });
  }

  if (policy.blockActiveFreezeAuthority && report.forensics.freezeAuthorityActive === true) {
    violations.push({
      rule: 'ACTIVE_FREEZE_AUTHORITY',
      severity: 'block',
      message: 'Solana RPC confirms freeze authority is active.',
      measured: 'ACTIVE',
      threshold: 'REVOKED',
    });
  } else if (report.forensics.freezeAuthorityActive === true) {
    violations.push({
      rule: 'ACTIVE_FREEZE_AUTHORITY',
      severity: 'warn',
      message: 'Freeze authority remains active.',
      measured: 'ACTIVE',
      threshold: 'REVOKED_RECOMMENDED',
    });
  }

  // Empirical round-trip friction check at the requested tradeSizeSol
  const estimatedFrictionBps = estimateFrictionBpsForSize(report, tradeSizeSol);
  if (estimatedFrictionBps !== null && estimatedFrictionBps > policy.maxFrictionBps) {
    violations.push({
      rule: 'MAX_ROUND_TRIP_FRICTION',
      severity: estimatedFrictionBps > policy.maxFrictionBps * 1.5 ? 'block' : 'warn',
      message: `Estimated round-trip friction at ${tradeSizeSol} SOL (${(estimatedFrictionBps / 100).toFixed(2)}%) exceeds policy limit (${(policy.maxFrictionBps / 100).toFixed(2)}%).`,
      measured: `${estimatedFrictionBps} bps`,
      threshold: `${policy.maxFrictionBps} bps`,
    });
  } else if (estimatedFrictionBps === null && !report.roundTrip.isUnsellableTrap) {
    violations.push({
      rule: 'EXIT_ROUTE_UNVERIFIED',
      severity: 'warn',
      message: 'No live Jupiter two-way route could be verified at requested size.',
      measured: 'UNAVAILABLE',
      threshold: `<= ${policy.maxFrictionBps} bps`,
    });
  }

  // Survival score floor check
  if (report.survival.score < policy.minSafetyScore) {
    violations.push({
      rule: 'MIN_SAFETY_SCORE',
      severity: report.survival.score < Math.max(25, policy.minSafetyScore - 15) ? 'block' : 'warn',
      message: `SONDE Survival Score (${report.survival.score}/100) is below policy floor (${policy.minSafetyScore}/100).`,
      measured: `${report.survival.score}/100`,
      threshold: `>= ${policy.minSafetyScore}/100`,
    });
  }

  // Wash-Bot Index ceiling check
  if (
    report.washIndex.classification !== 'insufficient_data' &&
    report.washIndex.washScore > policy.maxWashScore
  ) {
    violations.push({
      rule: 'MAX_WASH_INDEX',
      severity: report.washIndex.washScore >= 80 ? 'block' : 'warn',
      message: `Live trade-tape Wash-Bot Index (${report.washIndex.washScore}/100) exceeds limit (${policy.maxWashScore}/100).`,
      measured: `${report.washIndex.washScore}/100`,
      threshold: `<= ${policy.maxWashScore}/100`,
    });
  }

  const hasBlock = violations.some((v) => v.severity === 'block');
  const hasWarn = violations.some((v) => v.severity === 'warn');

  const decision: GuardrailDecision = hasBlock ? 'BLOCK' : hasWarn ? 'WARN' : 'ALLOW';

  return {
    decision,
    policy,
    estimatedFrictionBps,
    violations,
  };
}
