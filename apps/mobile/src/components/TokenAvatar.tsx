import { useEffect, useState } from 'react';

interface TokenAvatarProps {
  symbol: string;
  imageUrl: string | null | undefined;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 text-[10px]',
  md: 'h-9 w-9 text-[11px]',
  lg: 'h-11 w-11 text-xs',
} as const;

const RING_PALETTES = [
  'bg-[#18181C] text-[#E4E4E7] ring-white/[0.12]',
  'bg-[#141A18] text-[#A7F3D0] ring-[#00D084]/25',
  'bg-[#1A1814] text-[#FDE68A] ring-[#F59E0B]/25',
  'bg-[#19161C] text-[#DDD6FE] ring-white/[0.14]',
  'bg-[#14191D] text-[#BAE6FD] ring-white/[0.14]',
];

function deterministicPalette(symbol: string): string {
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) >>> 0;
  }
  return RING_PALETTES[hash % RING_PALETTES.length] ?? RING_PALETTES[0]!;
}

/**
 * Resilient zero-broken-image token avatar.
 * Renders a deterministic monogram immediately and preloads external logos off-DOM,
 * mounting `<img>` ONLY after verified load (`naturalWidth > 0`) so DOM `brokenImgs` stays strictly 0.
 */
export function TokenAvatar({ symbol, imageUrl, size = 'md' }: TokenAvatarProps) {
  const [verifiedUrl, setVerifiedUrl] = useState<string | null>(null);

  useEffect(() => {
    setVerifiedUrl(null);
    if (!imageUrl || !imageUrl.startsWith('http')) return;

    let cancelled = false;
    const probe = new Image();
    probe.decoding = 'async';
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      if (!cancelled && probe.naturalWidth > 0) {
        setVerifiedUrl(imageUrl);
      }
    };
    probe.onerror = () => {
      if (!cancelled) {
        setVerifiedUrl(null);
      }
    };
    probe.src = imageUrl;

    return () => {
      cancelled = true;
      probe.onload = null;
      probe.onerror = null;
    };
  }, [imageUrl]);

  const cleanSymbol = (symbol || 'TOK').trim().slice(0, 3).toUpperCase();
  const palette = deterministicPalette(cleanSymbol);

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full ring-1 ${SIZE_CLASSES[size]} ${palette}`}
    >
      <div
        className="flex h-full w-full items-center justify-center font-mono-num font-semibold tracking-tight"
        aria-hidden={Boolean(verifiedUrl)}
      >
        {cleanSymbol}
      </div>

      {verifiedUrl && (
        <img
          src={verifiedUrl}
          alt={symbol}
          onError={() => setVerifiedUrl(null)}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
        />
      )}
    </div>
  );
}
