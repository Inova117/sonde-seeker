import type { RoundTripAnalysis, RoundTripPoint, RoundTripProbeInput } from '../types.js';

const LAMPORTS_PER_SOL = 1_000_000_000;

/**
 * Estimates maximum trade size (in SOL) keeping empirical round-trip loss <= thresholdPct
 * using piecewise linear interpolation across measured Jupiter dual-leg probes.
 */
function interpolateMaxSafeSize(points: RoundTripPoint[], thresholdPct: number): number | null {
  const valid = points
    .filter((p) => p.sellSuccess && p.roundTripLossPct !== null)
    .sort((a, b) => a.sizeSol - b.sizeSol);

  if (valid.length === 0) return null;

  const first = valid[0]!;
  if (first.roundTripLossPct! > thresholdPct) {
    // Even the smallest probe exceeds threshold; scale proportionally down
    if (first.roundTripLossPct! <= 0) return 0;
    return Number(((first.sizeSol * thresholdPct) / first.roundTripLossPct!).toFixed(3));
  }

  let lastSafe = first;
  for (let i = 1; i < valid.length; i++) {
    const curr = valid[i]!;
    if (curr.roundTripLossPct! <= thresholdPct) {
      lastSafe = curr;
      continue;
    }
    // Interpolate between lastSafe and curr
    const lossDelta = curr.roundTripLossPct! - lastSafe.roundTripLossPct!;
    if (lossDelta <= 0) return Number(lastSafe.sizeSol.toFixed(3));
    const ratio = (thresholdPct - lastSafe.roundTripLossPct!) / lossDelta;
    const interpolated = lastSafe.sizeSol + ratio * (curr.sizeSol - lastSafe.sizeSol);
    return Number(interpolated.toFixed(3));
  }

  return Number(lastSafe.sizeSol.toFixed(3));
}

/**
 * Evaluates live Jupiter dual-leg (`SOL -> Token` and `Token -> SOL`) execution probes
 * to mathematically uncover honeypots, hidden sell taxes, and liquidity cliffs BEFORE
 * a mobile user ever signs a transaction on Seeker.
 */
export function analyzeRoundTripCurve(
  probes: RoundTripProbeInput[],
  solPriceUsd: number
): RoundTripAnalysis {
  if (probes.length === 0) {
    return {
      available: false,
      solPriceUsd,
      points: [],
      referenceLoss1SolPct: null,
      maxSafeSizeSol2Pct: null,
      maxSafeSizeSol5Pct: null,
      isUnsellableTrap: false,
      hasAsymmetricExitTrap: false,
      evidenceStatus: 'upstream_error',
      verdict: 'unavailable',
    };
  }

  const points: RoundTripPoint[] = probes
    .map((probe) => {
      let roundTripLossPct: number | null = null;
      let solReturned: number | null = null;

      if (probe.buySuccess && probe.sellSuccess && probe.sellOutLamports !== null && probe.lamportsIn > 0) {
        solReturned = Number((probe.sellOutLamports / LAMPORTS_PER_SOL).toFixed(6));
        const rawLoss = (1 - probe.sellOutLamports / probe.lamportsIn) * 100;
        // Clamp slightly negative arbitrage artifacts to 0
        roundTripLossPct = Number(Math.max(0, rawLoss).toFixed(3));
      }

      let asymmetryRatio: number | null = null;
      if (
        probe.buyPriceImpactPct !== null &&
        probe.sellPriceImpactPct !== null &&
        probe.sellPriceImpactPct > 0
      ) {
        const denom = Math.max(Math.abs(probe.buyPriceImpactPct), 0.05);
        asymmetryRatio = Number((Math.abs(probe.sellPriceImpactPct) / denom).toFixed(2));
      }

      const routeLabels = Array.from(new Set([...probe.buyRouteLabels, ...probe.sellRouteLabels]));

      return {
        sizeSol: probe.sizeSol,
        sizeUsd: Number(probe.sizeUsd.toFixed(2)),
        buySuccess: probe.buySuccess,
        sellSuccess: probe.sellSuccess,
        buyPriceImpactPct:
          probe.buyPriceImpactPct !== null ? Number(probe.buyPriceImpactPct.toFixed(3)) : null,
        sellPriceImpactPct:
          probe.sellPriceImpactPct !== null ? Number(probe.sellPriceImpactPct.toFixed(3)) : null,
        roundTripLossPct,
        asymmetryRatio,
        solReturned,
        routeLabels,
        error: probe.error,
        errorKind: probe.errorKind ?? (probe.error ? 'no_route' : 'none'),
        httpStatus: probe.httpStatus ?? null,
      };
    })
    .sort((a, b) => a.sizeSol - b.sizeSol);

  const anyBuySucceeded = points.some((p) => p.buySuccess);
  const anySellSucceeded = points.some((p) => p.sellSuccess);
  const anySellUpstreamError = points.some(
    (p) => p.buySuccess && !p.sellSuccess && p.errorKind === 'upstream_error'
  );
  const anyBuyUpstreamError = points.some(
    (p) => !p.buySuccess && p.errorKind === 'upstream_error'
  );
  const explicitSellNoRoute = points.some(
    (p) => p.buySuccess && !p.sellSuccess && p.errorKind !== 'upstream_error'
  );

  // Honeypot / unsellable trap: buys succeed AND sells explicitly have no exit route (NOT upstream 429/5xx),
  // OR immediate exit loses >= 85% on <= 1 SOL probe.
  const severeLossOnSmallProbe = points.some(
    (p) => p.sizeSol <= 1 && p.roundTripLossPct !== null && p.roundTripLossPct >= 85
  );
  const isUnsellableTrap =
    (anyBuySucceeded && !anySellSucceeded && explicitSellNoRoute && !anySellUpstreamError) ||
    severeLossOnSmallProbe;

  // Asymmetric exit trap: round-trip loss far exceeds expected 2x buy impact + 1.5% AMM fees,
  // indicating hidden transfer tax, sell-only slippage trap, or one-sided tick cliff
  const hasAsymmetricExitTrap = points.some((p) => {
    if (p.roundTripLossPct === null || p.buyPriceImpactPct === null) return false;
    const expectedSymmetricLoss = Math.abs(p.buyPriceImpactPct) * 2.2 + 2.5;
    return p.roundTripLossPct > Math.max(10, expectedSymmetricLoss * 1.8);
  });

  // Reference 1 SOL probe (or nearest available valid probe)
  const validSellPoints = points.filter((p) => p.roundTripLossPct !== null);
  let referencePoint: RoundTripPoint | null = null;
  if (validSellPoints.length > 0) {
    referencePoint = validSellPoints.reduce((closest, curr) =>
      Math.abs(curr.sizeSol - 1) < Math.abs(closest.sizeSol - 1) ? curr : closest
    );
  }

  const referenceLoss1SolPct = referencePoint?.roundTripLossPct ?? null;
  const maxSafeSizeSol2Pct = interpolateMaxSafeSize(points, 2.0);
  const maxSafeSizeSol5Pct = interpolateMaxSafeSize(points, 5.0);

  let evidenceStatus: RoundTripAnalysis['evidenceStatus'] = 'verified';
  let verdict: RoundTripAnalysis['verdict'];
  if (!anyBuySucceeded) {
    evidenceStatus = anyBuyUpstreamError ? 'upstream_error' : 'no_route';
    verdict = anyBuyUpstreamError ? 'evidence_unavailable' : 'unavailable';
  } else if (!anySellSucceeded && anySellUpstreamError) {
    // Upstream Jupiter 429/5xx/timeout must NEVER be misclassified as a honeypot!
    evidenceStatus = 'upstream_error';
    verdict = 'evidence_unavailable';
  } else if (isUnsellableTrap) {
    verdict = 'unsellable';
  } else if (hasAsymmetricExitTrap) {
    verdict = 'asymmetric_trap';
  } else if (referenceLoss1SolPct !== null && referenceLoss1SolPct >= 8) {
    verdict = 'steep_cliff';
  } else if (referenceLoss1SolPct !== null && referenceLoss1SolPct >= 2.5) {
    verdict = 'moderate_slippage';
  } else {
    verdict = 'clean';
  }

  return {
    available: anyBuySucceeded && !(verdict === 'evidence_unavailable'),
    solPriceUsd,
    points,
    referenceLoss1SolPct,
    maxSafeSizeSol2Pct,
    maxSafeSizeSol5Pct,
    isUnsellableTrap,
    hasAsymmetricExitTrap,
    evidenceStatus,
    verdict,
  };
}
