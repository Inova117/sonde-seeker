import { CheckCircle2, ExternalLink } from 'lucide-react';
import type { SwapPrepareResponse } from '../lib/api.js';
import { shortAddress } from '../lib/format.js';

export async function hashBase64TxSha256(base64: string): Promise<string> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface SwapEnvelopeCardProps {
  preparedTx: SwapPrepareResponse | null;
  txSignature: string | null;
}

export function SwapEnvelopeCard({ preparedTx, txSignature }: SwapEnvelopeCardProps) {
  if (txSignature) {
    return (
      <div className="mt-3 rounded-xl bg-[#00D084]/12 p-3 text-xs text-[#FAFAFA]">
        <div className="flex items-center gap-1.5 font-semibold text-[#00D084]">
          <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
          Transaction Signed &amp; Broadcast
        </div>
        <a
          href={`https://solscan.io/tx/${txSignature}`}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-flex items-center gap-1 font-mono-num text-[11px] text-[#00D084] underline"
        >
          {shortAddress(txSignature, 10, 10)} <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    );
  }

  if (!preparedTx) return null;
  const env = preparedTx.guardEnvelope;

  return (
    <div className="mt-3 rounded-xl bg-[#161619] p-3 text-[11px]">
      <div className="flex items-center justify-between text-[#00D084]">
        <span className="font-semibold">
          Bound Envelope ({env.exitVerdict} · {env.preflightVerified ? 'err: null' : 'UNVERIFIED'})
        </span>
        <span className="font-mono-num text-[10px] text-[#98989F]">
          Block ≤ {preparedTx.lastValidBlockHeight.toLocaleString('en-US')}
        </span>
      </div>
      <div className="mt-1.5 space-y-0.5 font-mono-num text-[10px] text-[#98989F]">
        <div>Signer: {shortAddress(env.connectedWallet, 6, 6)}</div>
        <div>
          Effective Min Out: {env.minOutputAmountRaw} raw (from {env.expectedOutAmountRaw} @{' '}
          {(env.slippageBps / 100).toFixed(2)}% Jupiter /swap slippage cap)
        </div>
        <div>Route SHA-256: {env.routeFingerprint.slice(0, 20)}…</div>
        <div>TxDigest SHA-256: {env.txMessageHash.slice(0, 20)}…</div>
        <div>Expires: {new Date(env.quoteExpiresAt).toLocaleTimeString()}</div>
      </div>
    </div>
  );
}
