import { triggerHaptic } from '../lib/seeker.js';

interface FeaturedProbesStripProps {
  onSelectMint: (mint: string) => void;
  onLaunchWalletMri: (address: string) => void;
}

const PROBES = [
  {
    id: 'jup',
    label: 'JUP',
    role: 'Clean SPL',
    kind: 'mint' as const,
    target: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    dotClass: 'bg-[#00D084]',
  },
  {
    id: 'usdc',
    label: 'USDC',
    role: 'Issuer Ctrl',
    kind: 'mint' as const,
    target: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    dotClass: 'bg-[#F59E0B]',
  },
  {
    id: 'pyusd',
    label: 'PYUSD',
    role: 'T22 Delegate',
    kind: 'mint' as const,
    target: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
    dotClass: 'bg-[#FF453A]',
  },
  {
    id: 'toly',
    label: 'Toly.sol',
    role: 'Wallet MRI',
    kind: 'wallet' as const,
    target: '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY',
    dotClass: 'bg-[#FAFAFA]',
  },
];

export function FeaturedProbesStrip({
  onSelectMint,
  onLaunchWalletMri,
}: FeaturedProbesStripProps) {
  return (
    <div className="mt-3.5">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[10px] font-medium uppercase tracking-wider text-[#98989F]">
          Featured Mainnet Probes
        </span>
        <span className="font-mono-num text-[10px] text-[#98989F]">1-Tap Archetypes</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {PROBES.map((probe) => (
          <button
            key={probe.id}
            type="button"
            onClick={() => {
              void triggerHaptic('light');
              if (probe.kind === 'wallet') {
                onLaunchWalletMri(probe.target);
              } else {
                onSelectMint(probe.target);
              }
            }}
            className="flex flex-col items-start rounded-xl border border-white/[0.07] bg-[#111113] px-2.5 py-2 text-left transition-colors active:scale-[0.98] hover:border-white/[0.16] hover:bg-[#161619]"
          >
            <div className="flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${probe.dotClass}`} />
              <span className="truncate text-[11px] font-semibold text-[#FAFAFA]">
                {probe.label}
              </span>
            </div>
            <span className="mt-0.5 truncate font-mono-num text-[9px] text-[#98989F]">
              {probe.role}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
