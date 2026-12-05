import { useMemo, useState } from 'react';
import type { TokenMriReport } from '@sonde/core';
import { Check, Copy, Download, Share2, ShieldCheck, X } from 'lucide-react';
import { formatCompactUsd, formatUsdPrice, shortAddress } from '../lib/format.js';
import { shareMriReport, triggerHaptic } from '../lib/seeker.js';

interface MriProofCardModalProps {
  open: boolean;
  report: TokenMriReport;
  onClose: () => void;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildProofCardSvg(report: TokenMriReport): string {
  const accent =
    report.survival.verdict === 'CLEAR'
      ? '#10B981'
      : report.survival.verdict === 'CAUTION'
        ? '#F59E0B'
        : '#EF4444';

  const symbol = escapeXml(report.token.symbol.slice(0, 14));
  const mintShort = escapeXml(shortAddress(report.mint, 8, 8));
  const price = escapeXml(formatUsdPrice(report.token.priceUsd));
  const liq = escapeXml(formatCompactUsd(report.liquidity.totalLiquidityUsd));
  const rtLoss =
    report.roundTrip.referenceLoss1SolPct !== null
      ? `-${report.roundTrip.referenceLoss1SolPct.toFixed(2)}%`
      : report.roundTrip.isUnsellableTrap
        ? 'BLOCKED'
        : 'N/A';
  const wbi = `${report.washIndex.washScore}/100`;
  const standard = escapeXml(report.forensics.tokenStandard.toUpperCase());
  const authLabel =
    report.forensics.mintAuthorityActive || report.forensics.freezeAuthorityActive
      ? 'AUTH ACTIVE'
      : 'REVOKED';
  const receiptHash = escapeXml((report.receiptSha256 ?? 'unhashed').slice(0, 32));
  const slotStr = report.onChain.slot ? `#${report.onChain.slot.toLocaleString('en-US')}` : 'Live';
  const ts = escapeXml(`${report.generatedAt.replace('T', ' ').slice(0, 19)} UTC`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="460" viewBox="0 0 800 460">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B0E14"/>
      <stop offset="100%" stop-color="#111722"/>
    </linearGradient>
  </defs>
  <rect width="800" height="460" rx="28" fill="url(#bg)"/>
  <rect x="14" y="14" width="772" height="432" rx="22" fill="none" stroke="#222C3C" stroke-width="2"/>

  <!-- Top Bar -->
  <text x="42" y="56" fill="#10B981" font-family="Inter, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2">SONDE · SOLANA SEEKER MRI PROOF CARD</text>
  <rect x="598" y="34" width="160" height="32" rx="16" fill="#131B27" stroke="#243245"/>
  <text x="678" y="55" text-anchor="middle" fill="#CBD5E1" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="600">Data by CoinGecko API</text>

  <!-- Token Identity & Score -->
  <text x="42" y="114" fill="#F8FAFC" font-family="Inter, Arial, sans-serif" font-size="38" font-weight="700">${symbol}</text>
  <text x="42" y="142" fill="#94A3B8" font-family="JetBrains Mono, monospace" font-size="14">${mintShort}  ·  ${price}</text>

  <rect x="572" y="84" width="186" height="82" rx="18" fill="#0A0D12" stroke="${accent}" stroke-width="2"/>
  <text x="665" y="128" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="34" font-weight="700">${report.survival.score}/100</text>
  <text x="665" y="152" text-anchor="middle" fill="${accent}" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700" letter-spacing="1.5">${report.survival.verdict}</text>

  <!-- 4 Quant Proof Tiles -->
  <g font-family="JetBrains Mono, monospace">
    <rect x="42" y="190" width="168" height="94" rx="16" fill="#0B0F16" stroke="#1E2736"/>
    <text x="58" y="218" fill="#64748B" font-family="Inter, Arial, sans-serif" font-size="11">1 SOL EXIT LOSS</text>
    <text x="58" y="256" fill="${accent}" font-size="24" font-weight="700">${rtLoss}</text>

    <rect x="224" y="190" width="168" height="94" rx="16" fill="#0B0F16" stroke="#1E2736"/>
    <text x="240" y="218" fill="#64748B" font-family="Inter, Arial, sans-serif" font-size="11">WASH-BOT INDEX</text>
    <text x="240" y="256" fill="#F1F5F9" font-size="24" font-weight="700">${wbi}</text>

    <rect x="406" y="190" width="168" height="94" rx="16" fill="#0B0F16" stroke="#1E2736"/>
    <text x="422" y="218" fill="#64748B" font-family="Inter, Arial, sans-serif" font-size="11">RESERVES (USD)</text>
    <text x="422" y="256" fill="#F1F5F9" font-size="24" font-weight="700">${liq}</text>

    <rect x="588" y="190" width="170" height="94" rx="16" fill="#0B0F16" stroke="#1E2736"/>
    <text x="604" y="218" fill="#64748B" font-family="Inter, Arial, sans-serif" font-size="11">ON-CHAIN CUSTODY</text>
    <text x="604" y="246" fill="#F1F5F9" font-size="15" font-weight="700">${standard}</text>
    <text x="604" y="268" fill="#94A3B8" font-size="12">${authLabel}</text>
  </g>

  <!-- Cryptographic Receipt Footer -->
  <rect x="42" y="312" width="716" height="106" rx="16" fill="#090C11" stroke="#1C2533"/>
  <text x="62" y="342" fill="#10B981" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="700">CRYPTOGRAPHIC SNAPSHOT RECEIPT (SHA-256)</text>
  <text x="62" y="370" fill="#E2E8F0" font-family="JetBrains Mono, monospace" font-size="15">${receiptHash}…</text>
  <text x="62" y="400" fill="#64748B" font-family="JetBrains Mono, monospace" font-size="12">Solana Mainnet Slot ${slotStr}  ·  ${ts}  ·  Data by CoinGecko API + Jupiter v1</text>
</svg>`;
}

export function MriProofCardModal({ open, report, onClose }: MriProofCardModalProps) {
  const [copiedHash, setCopiedHash] = useState(false);
  const [exporting, setExporting] = useState(false);

  const svgMarkup = useMemo(() => buildProofCardSvg(report), [report]);

  if (!open) return null;

  const handleDownloadPng = async () => {
    setExporting(true);
    try {
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG render failed'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 920;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 1600, 920);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `sonde-mri-${report.token.symbol.toLowerCase()}-${report.survival.score}.png`;
        link.click();
      }
      URL.revokeObjectURL(url);
      await triggerHaptic('success');
    } catch {
      // Fallback: download SVG directly
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `sonde-mri-${report.token.symbol.toLowerCase()}.svg`;
      link.click();
    } finally {
      setExporting(false);
    }
  };

  const handleCopyHash = async () => {
    if (!report.receiptSha256) return;
    try {
      await navigator.clipboard.writeText(report.receiptSha256);
      setCopiedHash(true);
      await triggerHaptic('light');
      window.setTimeout(() => setCopiedHash(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    const rtText =
      report.roundTrip.referenceLoss1SolPct !== null
        ? `-${report.roundTrip.referenceLoss1SolPct.toFixed(2)}%`
        : 'Blocked/N/A';
    const summaryLines = [
      `${report.token.symbol} (${report.mint})`,
      `Survival Score: ${report.survival.score}/100 [${report.survival.verdict}]`,
      `1 SOL Exit Loss: ${rtText}`,
      `Wash-Bot Index: ${report.washIndex.washScore}/100 | Liquidity: ${formatCompactUsd(report.liquidity.totalLiquidityUsd)}`,
      `SHA-256 Receipt: ${report.receiptSha256 ?? 'N/A'}`,
      'Data by CoinGecko API + Solana Mainnet RPC + Jupiter v1',
    ].join('\n');

    await shareMriReport(
      `SONDE MRI Proof · ${report.token.symbol} (${report.survival.score}/100 ${report.survival.verdict})`,
      summaryLines
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 backdrop-blur-md sm:items-center">
      <div className="w-full max-w-[440px] rounded-t-3xl border border-white/[0.09] bg-[#0E0E10] p-4 shadow-2xl sm:rounded-3xl safe-bottom">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-white">Verifiable MRI Proof Card</h3>
              <p className="text-[11px] text-slate-400">SHA-256 snapshot ready for X / Telegram / Audit</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#202736] bg-[#141922] p-2 text-slate-400 hover:text-white"
            aria-label="Close proof card"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live crisp SVG preview rendered safely via data URI */}
        <div className="mt-3.5 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#090B0E]">
          <img
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`}
            alt={`SONDE MRI Proof Card for ${report.token.symbol}`}
            className="block h-auto w-full"
          />
        </div>

        {report.receiptSha256 && (
          <button
            type="button"
            onClick={handleCopyHash}
            className="mt-3 flex w-full items-center justify-between rounded-xl border border-[#1E2735] bg-[#11161F] px-3 py-2 text-left font-mono-num text-[10px] text-slate-300 hover:border-emerald-500/40"
          >
            <span className="truncate pr-2">SHA-256: {report.receiptSha256}</span>
            {copiedHash ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
          </button>
        )}

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={exporting}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Rendering…' : 'Download PNG'}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#253043] bg-[#141A24] py-2.5 text-xs font-semibold text-slate-100 hover:border-slate-500"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share Alert
          </button>
        </div>
      </div>
    </div>
  );
}
