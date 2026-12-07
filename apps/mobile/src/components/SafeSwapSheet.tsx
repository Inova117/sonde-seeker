import { useEffect, useState } from 'react';
import type { TokenMriReport } from '@sonde/core';
import {
  Fingerprint,
  Loader2,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { api, type SingleRoundTripResponse, type SwapPrepareResponse } from '../lib/api.js';
import type { ConnectedWallet } from '../lib/mwa.js';
import { formatCompactUsd, shortAddress } from '../lib/format.js';
import { triggerHaptic } from '../lib/seeker.js';
import { AttributionBadge } from './AttributionBadge.js';
import { SafetyInterlock } from './SafetyInterlock.js';
import { SwapEnvelopeCard, hashBase64TxSha256 } from './SwapEnvelopeCard.js';

interface SafeSwapSheetProps {
  open: boolean;
  report: TokenMriReport;
  wallet: ConnectedWallet | null;
  onWalletConnected: (wallet: ConnectedWallet) => void;
  onClose: () => void;
}

const SIZE_PRESETS = [0.25, 0.5, 1, 2, 5];

export function SafeSwapSheet({
  open,
  report,
  wallet,
  onWalletConnected,
  onClose,
}: SafeSwapSheetProps) {
  const [sizeSol, setSizeSol] = useState<number>(1);
  const [slippageBps, setSlippageBps] = useState<number>(150);
  const [quote, setQuote] = useState<SingleRoundTripResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [interlockArmed, setInterlockArmed] = useState(false);

  const [txBusy, setTxBusy] = useState(false);
  const [preparedTx, setPreparedTx] = useState<SwapPrepareResponse | null>(null);
  const [txSignature, setTxSignature] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const rtLoss = quote?.point?.roundTripLossPct ?? report.roundTrip.referenceLoss1SolPct;
  const requiresInterlock =
    report.survival.score < 55 ||
    report.roundTrip.isUnsellableTrap ||
    (rtLoss !== null && rtLoss > 5);

  useEffect(() => {
    if (!open) return;
    // Reset interlock & prepared tx whenever modal opens or quote parameters change
    void sizeSol;
    void slippageBps;
    setInterlockArmed(false);
    setPreparedTx(null);
    setTxSignature(null);
    setActionError(null);
  }, [open, sizeSol, slippageBps]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError(null);

    api
      .quoteRoundTrip(report.mint, sizeSol, slippageBps)
      .then((res) => {
        if (!cancelled) setQuote(res);
      })
      .catch((err) => {
        if (!cancelled) setQuoteError(err instanceof Error ? err.message : 'Quote failed');
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, report.mint, sizeSol, slippageBps]);

  if (!open) return null;

  const handleConnect = async () => {
    setActionError(null);
    try {
      const { connectSolanaWallet } = await import('../lib/mwa.js');
      const connected = await connectSolanaWallet();
      onWalletConnected(connected);
      await triggerHaptic('success');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Wallet connection failed');
    }
  };

  const handlePrepareTx = async () => {
    setActionError(null);
    if (!wallet) {
      setActionError('Connect your Solana wallet first so exact-byte simulation runs for your account.');
      return;
    }
    if (!quote?.boundQuote) {
      setActionError('Live exit-verified quote required before preparing transaction.');
      return;
    }
    if (Date.now() > Date.parse(quote.boundQuote.quoteExpiresAt)) {
      setActionError('Bound quote expired (>25s). Tap a trade size to refresh live exit evidence.');
      return;
    }
    setTxBusy(true);
    try {
      const built = await api.prepareSwap({
        userPublicKey: wallet.publicKey,
        outputMint: report.mint,
        sizeSol,
        slippageBps,
        quoteId: quote.boundQuote.quoteId,
        expectedRouteFingerprint: quote.boundQuote.routeFingerprint,
      });

      const localTxHash = await hashBase64TxSha256(built.unsignedTransactionBase64);
      if (localTxHash !== built.guardEnvelope.txMessageHash) {
        throw new Error('Transaction integrity check failed: txMessageHash mismatch.');
      }
      if (built.guardEnvelope.exitVerdict === 'BLOCK') {
        throw new Error('SwapGuardEnvelope verdict is BLOCK; signing refused.');
      }
      const hasLiteralNullPreflightErr =
        built.guardEnvelope.preflightVerified === true &&
        Object.prototype.hasOwnProperty.call(built.guardEnvelope, 'preflightProgramError') &&
        built.guardEnvelope.preflightProgramError === null;
      if (!hasLiteralNullPreflightErr) {
        throw new Error('Preflight simulation did not return literal err: null; signing refused.');
      }

      setPreparedTx(built);
      await triggerHaptic('light');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Transaction prepare/preflight failed');
      await triggerHaptic('warning');
    } finally {
      setTxBusy(false);
    }
  };

  const handleConfirmAndSign = async () => {
    setActionError(null);
    if (!wallet || !preparedTx) return;
    const env = preparedTx.guardEnvelope;
    if (Date.now() > Date.parse(env.quoteExpiresAt)) {
      setPreparedTx(null);
      setActionError('Bound quote expired before confirmation. Re-run Step 1 to refresh.');
      return;
    }
    if (env.connectedWallet !== wallet.publicKey) {
      setPreparedTx(null);
      setActionError('Connected wallet changed since preparation. Re-run Step 1.');
      return;
    }
    const hasLiteralNullPreflightErr =
      env.preflightVerified === true &&
      Object.prototype.hasOwnProperty.call(env, 'preflightProgramError') &&
      env.preflightProgramError === null;
    if (!hasLiteralNullPreflightErr || env.exitVerdict === 'BLOCK') {
      setActionError('Preflight not verified with literal err: null or verdict is BLOCK; signing refused.');
      return;
    }
    setTxBusy(true);
    try {
      const localTxHash = await hashBase64TxSha256(preparedTx.unsignedTransactionBase64);
      if (localTxHash !== env.txMessageHash) {
        throw new Error('Transaction digest changed before MWA handoff; signing refused.');
      }
      const { signAndSendUnsignedTx } = await import('../lib/mwa.js');
      const sig = await signAndSendUnsignedTx(preparedTx.unsignedTransactionBase64, wallet, {
        expectedWalletPubkey: env.connectedWallet,
        quoteExpiresAtIso: env.quoteExpiresAt,
      });
      setTxSignature(sig);
      await triggerHaptic('success');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'MWA signing failed');
      await triggerHaptic('warning');
    } finally {
      setTxBusy(false);
    }
  };

  const isHardBlocked = report.roundTrip.isUnsellableTrap || report.forensics.isNonTransferable;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 backdrop-blur-md sm:items-center">
      <div className="max-h-[92vh] w-full max-w-[440px] overflow-y-auto rounded-t-3xl border border-white/[0.09] bg-[#0E0E10] p-4 shadow-2xl sm:rounded-3xl safe-bottom">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#FAFAFA]">
              Safe-Exit Swap · {report.token.symbol}
            </h3>
            <p className="text-[11px] text-[#98989F]">
              Round-trip verified Jupiter v1 execution for Seeker MWA
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#161619] text-[#98989F] hover:text-[#FAFAFA]"
            aria-label="Close swap sheet"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* One-thumb SOL size selector */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px] text-[#98989F]">
            <span>Position Size (SOL)</span>
            <span className="font-mono-num text-[#FAFAFA]">
              ≈ {formatCompactUsd(sizeSol * report.solPriceUsd)}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1.5">
            {SIZE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setSizeSol(preset);
                  void triggerHaptic('light');
                }}
                className={`rounded-xl py-2 font-mono-num text-xs font-semibold transition-colors ${
                  sizeSol === preset
                    ? 'bg-[#FAFAFA] text-black'
                    : 'bg-[#161619] text-[#FAFAFA] hover:bg-white/[0.14]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[#161619] px-3 py-2">
            <span className="text-[11px] text-[#98989F]">Max Slippage Cap</span>
            <div className="flex gap-1">
              {[50, 150, 300].map((bps) => (
                <button
                  key={bps}
                  type="button"
                  onClick={() => setSlippageBps(bps)}
                  className={`rounded-md px-2 py-0.5 font-mono-num text-[11px] ${
                    slippageBps === bps
                      ? 'bg-white/[0.15] font-semibold text-[#FAFAFA]'
                      : 'text-[#98989F] hover:text-[#FAFAFA]'
                  }`}
                >
                  {(bps / 100).toFixed(1)}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live dual-leg simulation readout */}
        <div className="mt-3 rounded-2xl bg-[#161619] p-3.5">
          <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-[#98989F]">
            <span>Live Round-Trip Verification</span>
            {quoteLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D084]" />}
          </div>

          {quoteError ? (
            <div className="mt-2 text-xs text-[#FF453A]">{quoteError}</div>
          ) : quote?.point ? (
            <div className="mt-2.5 space-y-1.5 font-mono-num text-xs">
              <div className="flex justify-between">
                <span className="text-[#98989F]">Buy Price Impact</span>
                <span className="text-[#FAFAFA]">
                  {quote.point.buyPriceImpactPct !== null
                    ? `${quote.point.buyPriceImpactPct.toFixed(2)}%`
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#98989F]">Immediate Exit Return</span>
                <span className="text-[#FAFAFA]">
                  {quote.point.solReturned !== null
                    ? `${quote.point.solReturned.toFixed(4)} SOL`
                    : 'Unsellable'}
                </span>
              </div>
              <div className="flex justify-between border-t border-white/[0.07] pt-1.5">
                <span className="text-[#FAFAFA]">Total Round-Trip Loss</span>
                <span
                  className={`font-semibold ${
                    quote.point.roundTripLossPct === null || quote.point.roundTripLossPct > 5
                      ? 'text-[#FF453A]'
                      : quote.point.roundTripLossPct > 2
                        ? 'text-[#F59E0B]'
                        : 'text-[#00D084]'
                  }`}
                >
                  {quote.point.roundTripLossPct !== null
                    ? `-${quote.point.roundTripLossPct.toFixed(2)}%`
                    : 'Blocked'}
                </span>
              </div>
              {quote.point.routeLabels.length > 0 && (
                <div className="pt-1 text-[10px] text-[#98989F]">
                  Venues: {quote.point.routeLabels.join(' · ')}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-2 text-xs text-[#98989F]">Calculating empirical exit curve…</div>
          )}
        </div>

        {isHardBlocked && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#FF453A]/15 p-3 text-xs text-[#FAFAFA]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF453A]" strokeWidth={1.75} />
            <div>
              <div className="font-semibold text-[#FF453A]">Execution Blocked by SONDE Guard</div>
              <p className="mt-0.5 text-[11px] text-[#E4E4E7]">
                Live Jupiter simulation confirms this mint cannot be exited cleanly back to SOL.
              </p>
            </div>
          </div>
        )}

        {!isHardBlocked && requiresInterlock && (
          <SafetyInterlock
            survivalScore={report.survival.score}
            armed={interlockArmed}
            onArmed={() => setInterlockArmed(true)}
          />
        )}

        <div className="mt-4 space-y-2">
          {!wallet ? (
            <button
              type="button"
              onClick={handleConnect}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#161619] py-2.5 text-xs font-semibold text-[#FAFAFA] hover:bg-white/[0.14]"
            >
              <Wallet className="h-4 w-4 text-[#00D084]" strokeWidth={1.75} />
              Connect Seeker MWA / Solana Wallet
            </button>
          ) : (
            <div className="flex items-center justify-between rounded-xl bg-[#161619] px-3 py-2 text-[11px]">
              <span className="text-[#00D084]">{wallet.label}</span>
              <span className="font-mono-num text-[#FAFAFA]">
                {shortAddress(wallet.publicKey, 5, 5)}
              </span>
            </div>
          )}

          {!isHardBlocked && !preparedTx && (
            <button
              type="button"
              disabled={txBusy || !wallet || (requiresInterlock && !interlockArmed) || quoteLoading}
              onClick={handlePrepareTx}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#00D084] py-3 text-xs font-semibold text-black transition-opacity hover:brightness-110 disabled:opacity-40"
            >
              {txBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" strokeWidth={2} />}
              {wallet ? `Step 1: Prepare & Simulate (${sizeSol} SOL)` : 'Connect Wallet to Prepare & Simulate'}
            </button>
          )}
          {!isHardBlocked && preparedTx && !txSignature && (
            <button
              type="button"
              disabled={txBusy || !preparedTx.guardEnvelope.preflightVerified}
              onClick={handleConfirmAndSign}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#00D084] py-3 text-xs font-semibold text-black transition-opacity hover:brightness-110 disabled:opacity-40"
            >
              {txBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" strokeWidth={2} />}
              Step 2: Confirm &amp; Sign via {wallet?.label ?? 'MWA'}
            </button>
          )}
        </div>

        {actionError && (
          <div className="mt-2.5 rounded-xl bg-[#FF453A]/12 p-2.5 text-[11px] text-[#FF8A80]">
            {actionError}
          </div>
        )}

        <SwapEnvelopeCard preparedTx={preparedTx} txSignature={txSignature} />

        <div className="mt-4 flex justify-center">
          <AttributionBadge compact />
        </div>
      </div>
    </div>
  );
}
