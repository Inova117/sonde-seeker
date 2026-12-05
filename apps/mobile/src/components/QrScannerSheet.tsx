import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ClipboardPaste, QrCode, X } from 'lucide-react';
import { extractSolanaMintFromInput } from '../lib/solanaAddress.js';
import { triggerHaptic } from '../lib/seeker.js';

interface QrScannerSheetProps {
  open: boolean;
  onClose: () => void;
  onDetectedMint: (mint: string) => void;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
  }
}

export function QrScannerSheet({ open, onClose, onDetectedMint }: QrScannerSheetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'active' | 'unsupported' | 'denied'>('idle');
  const [decoderEngine, setDecoderEngine] = useState<'native' | 'jsqr'>('jsqr');
  const [manualInput, setManualInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let stream: MediaStream | null = null;
    let cancelled = false;
    let timerId: number | null = null;

    async function handleDecodedRaw(rawValue: string): Promise<boolean> {
      const mint = extractSolanaMintFromInput(rawValue);
      if (mint) {
        await triggerHaptic('success');
        onDetectedMint(mint);
        onClose();
        return true;
      }
      return false;
    }

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState('unsupported');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('active');

        const nativeDetector =
          typeof window.BarcodeDetector === 'function'
            ? new window.BarcodeDetector({ formats: ['qr_code'] })
            : null;
        setDecoderEngine(nativeDetector ? 'native' : 'jsqr');

        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          const video = videoRef.current;

          if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
            // Engine A: Native hardware BarcodeDetector when supported
            if (nativeDetector) {
              try {
                const results = await nativeDetector.detect(video);
                for (const item of results) {
                  if (item.rawValue && (await handleDecodedRaw(item.rawValue))) {
                    return;
                  }
                }
              } catch {
                // Fall through to universal jsQR canvas decoder
              }
            }

            // Engine B: Universal offscreen Canvas + jsQR (works in 100% of Android WebViews & browsers)
            const canvas = canvasRef.current;
            if (canvas) {
              const targetW = Math.min(480, video.videoWidth);
              const targetH = Math.round((video.videoHeight / video.videoWidth) * targetW);
              if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (decoded?.data && (await handleDecodedRaw(decoded.data))) {
                  return;
                }
              }
            }
          }

          timerId = window.setTimeout(scanFrame, 260);
        };

        scanFrame();
      } catch {
        setCameraState('denied');
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (stream) {
        for (const t of stream.getTracks()) t.stop();
      }
    };
  }, [open, onClose, onDetectedMint]);

  if (!open) return null;

  const handleSubmitManual = async (rawValue: string) => {
    const mint = extractSolanaMintFromInput(rawValue);
    if (!mint) {
      setError('No valid Solana Base58 mint found. Paste a mint, solana: URI, or explorer URL.');
      await triggerHaptic('warning');
      return;
    }
    setError(null);
    await triggerHaptic('success');
    onDetectedMint(mint);
    onClose();
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setManualInput(text);
        await handleSubmitManual(text);
      }
    } catch {
      setError('Clipboard read unavailable. Paste manually into the input field below.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 backdrop-blur-md sm:items-center">
      <div className="w-full max-w-[440px] rounded-t-3xl border border-white/[0.09] bg-[#0E0E10] p-4 shadow-2xl sm:rounded-3xl safe-bottom">
        {/* Hidden offscreen canvas for universal jsQR frame decoding */}
        <canvas ref={canvasRef} className="hidden" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12">
              <QrCode className="h-4 w-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">Point-and-Scan Mint MRI</h3>
              <p className="text-[11px] text-slate-400">Universal QR (jsQR + BarcodeDetector) &amp; Solana Pay</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#202736] bg-[#141922] p-2 text-slate-400 hover:text-white"
            aria-label="Close scanner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Camera viewfinder */}
        <div className="relative mt-4 overflow-hidden rounded-2xl border border-[#202938] bg-[#07090D]">
          {cameraState === 'active' ? (
            <div className="relative aspect-[4/3] w-full">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-40 w-40 rounded-2xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(9,11,14,0.45)]" />
              </div>
              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/80 px-3 py-1 font-mono-num text-[10px] text-emerald-300">
                {decoderEngine === 'native'
                  ? 'Live QR armed · Native + jsQR'
                  : 'Live QR armed · Universal jsQR Canvas'}
              </div>
            </div>
          ) : (
            <div className="flex aspect-[16/9] flex-col items-center justify-center gap-2 p-4 text-center">
              <Camera className="h-7 w-7 text-slate-500" />
              <div className="text-xs font-medium text-slate-300">
                {cameraState === 'denied'
                  ? 'Camera permission not granted in this browser'
                  : 'Universal QR Camera ready on Solana Seeker Android'}
              </div>
              <p className="max-w-[290px] text-[11px] text-slate-500">
                Paste any Solana mint address, solana: pay URI, or Solscan/GeckoTerminal URL below.
              </p>
            </div>
          )}
        </div>

        {/* Manual mint / URI decoder */}
        <div className="mt-3.5 space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void handleSubmitManual(manualInput);
                }
              }}
              placeholder="Paste mint address, solana: URI, or URL..."
              className="w-full rounded-xl border border-[#242E3E] bg-[#11161F] px-3 py-2.5 font-mono-num text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={handlePaste}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#242E3E] bg-[#151B26] px-3 text-xs font-medium text-slate-200 hover:border-slate-500"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste
            </button>
          </div>

          {error && <p className="text-[11px] text-rose-400">{error}</p>}

          <button
            type="button"
            onClick={() => void handleSubmitManual(manualInput)}
            disabled={!manualInput.trim()}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 transition-opacity hover:bg-emerald-400 disabled:opacity-40"
          >
            Run 3-Layer MRI Scan
          </button>

          <div className="pt-1">
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-slate-500">
              Quick Mainnet Benchmarks
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
                { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
                { label: 'PYTH', mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => void handleSubmitManual(preset.mint)}
                  className="rounded-lg border border-[#202938] bg-[#131822] py-1.5 font-mono-num text-[11px] font-medium text-slate-300 hover:border-emerald-500/40 hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
