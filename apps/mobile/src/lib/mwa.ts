import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { transact } from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';

export interface ConnectedWallet {
  publicKey: string;
  provider: 'seeker-mwa' | 'injected-solana';
  label: string;
}

interface InjectedSolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  publicKey?: { toBase58(): string };
  connect: () => Promise<{ publicKey: { toBase58(): string } }>;
  signAndSendTransaction?: (
    tx: VersionedTransaction
  ) => Promise<{ signature: string } | string>;
}

declare global {
  interface Window {
    solana?: InjectedSolanaProvider;
    phantom?: { solana?: InjectedSolanaProvider };
  }
}

const APP_IDENTITY = {
  name: 'SONDE Seeker Terminal',
  uri: 'https://sonde.app',
  icon: '/icon.svg',
};

function isAndroidDevice(): boolean {
  return typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
}

function getInjectedProvider(): InjectedSolanaProvider | null {
  if (typeof window === 'undefined') return null;
  return window.phantom?.solana ?? window.solana ?? null;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeMwaAddress(addressBase64OrBase58: string): string {
  // MWA 2.0 returns base64-encoded 32-byte public keys
  try {
    const bytes = base64ToBytes(addressBase64OrBase58);
    if (bytes.length === 32) {
      return new PublicKey(bytes).toBase58();
    }
  } catch {
    // fallback to base58
  }
  return new PublicKey(addressBase64OrBase58).toBase58();
}

/**
 * Connects via Solana Mobile Wallet Adapter 2.0 (Seeker Seed Vault / Saga / Android wallets)
 * on Android devices, or falls back to injected Solana browser wallets (Phantom / Solflare / Backpack).
 */
export async function connectSolanaWallet(): Promise<ConnectedWallet> {
  if (isAndroidDevice()) {
    try {
      const mwaResult = await transact(async (wallet) => {
        const auth = await wallet.authorize({
          chain: 'solana:mainnet',
          identity: APP_IDENTITY,
        });
        const account = auth.accounts[0];
        if (!account) throw new Error('No Solana account authorized via MWA');
        let walletLabel = 'MWA 2.0 Wallet';
        if (typeof auth.wallet_uri_base === 'string' && auth.wallet_uri_base.length > 0) {
          try {
            walletLabel = `MWA (${new URL(auth.wallet_uri_base).hostname})`;
          } catch {
            walletLabel = 'MWA 2.0 Wallet';
          }
        }
        return {
          pubkey: decodeMwaAddress(account.address),
          label: walletLabel,
        };
      });
      return {
        publicKey: mwaResult.pubkey,
        provider: 'seeker-mwa',
        label: mwaResult.label,
      };
    } catch (mwaErr) {
      const injected = getInjectedProvider();
      if (!injected) {
        throw mwaErr instanceof Error
          ? mwaErr
          : new Error('Mobile Wallet Adapter authorization failed.');
      }
    }
  }

  const injected = getInjectedProvider();
  if (injected) {
    const resp = await injected.connect();
    const label = injected.isPhantom
      ? 'Phantom'
      : injected.isSolflare
        ? 'Solflare'
        : injected.isBackpack
          ? 'Backpack'
          : 'Solana Wallet';
    return {
      publicKey: resp.publicKey.toBase58(),
      provider: 'injected-solana',
      label,
    };
  }

  throw new Error(
    'No Solana MWA wallet or browser wallet extension detected. On Solana Seeker, tap Connect to invoke Seed Vault via MWA 2.0.'
  );
}

/**
 * Signs and broadcasts a Jupiter VersionedTransaction via MWA 2.0 (Seeker Seed Vault)
 * or an injected Solana wallet.
 */
export async function signAndSendUnsignedTx(
  unsignedTxBase64: string,
  wallet: ConnectedWallet,
  guard?: { expectedWalletPubkey: string; quoteExpiresAtIso: string }
): Promise<string> {
  const tx = VersionedTransaction.deserialize(base64ToBytes(unsignedTxBase64));

  if (wallet.provider === 'seeker-mwa') {
    const signature = await transact(async (mwaWallet) => {
      const auth = await mwaWallet.authorize({
        chain: 'solana:mainnet',
        identity: APP_IDENTITY,
      });
      // Post-auth rechecks (parity with native Kotlin MwaWalletController):
      if (guard && Date.now() >= Date.parse(guard.quoteExpiresAtIso)) {
        throw new Error('Refused: Bound quote expired during MWA authorization (>25s). Re-run Step 1.');
      }
      const firstAccount = auth.accounts[0];
      if (!firstAccount?.address) {
        throw new Error('Refused: MWA authorization returned zero accounts.');
      }
      const authorizedPubkey = decodeMwaAddress(firstAccount.address);
      const expectedPubkey = guard?.expectedWalletPubkey ?? wallet.publicKey;
      const decodedBytes = new PublicKey(authorizedPubkey).toBytes();
      if (decodedBytes.length !== 32 || authorizedPubkey !== expectedPubkey) {
        throw new Error(
          `Refused: MWA authorized account (${authorizedPubkey}) does not match preflighted wallet (${expectedPubkey}).`
        );
      }

      const sigs = await mwaWallet.signAndSendTransactions({
        transactions: [tx],
      });
      const first = sigs[0];
      if (!first) throw new Error('MWA did not return a transaction signature');
      return first;
    });
    return signature;
  }

  if (guard && Date.now() >= Date.parse(guard.quoteExpiresAtIso)) {
    throw new Error('Refused: Bound quote expired before wallet signing (>25s). Re-run Step 1.');
  }

  const injected = getInjectedProvider();
  if (!injected?.signAndSendTransaction) {
    throw new Error('Connected wallet does not support VersionedTransaction signing.');
  }

  const res = await injected.signAndSendTransaction(tx);
  return typeof res === 'string' ? res : res.signature;
}

const SOLANA_MINT_RE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

/**
 * Extracts a valid Solana mint address from raw Base58 text, `solana:` URIs,
 * Solscan, Birdeye, DexScreener, or GeckoTerminal QR codes/links.
 */
export function extractSolanaMintFromInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Check Solana Pay `spl-token=` parameter first if present
  try {
    if (trimmed.startsWith('solana:') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const normalized = trimmed.startsWith('solana:')
        ? trimmed.replace(/^solana:/, 'https://solana.pay/')
        : trimmed;
      const url = new URL(normalized);
      const splToken = url.searchParams.get('spl-token') ?? url.searchParams.get('mint');
      if (splToken && isValidSolanaPublicKey(splToken)) {
        return splToken;
      }
    }
  } catch {
    // ignore URL parse error and fall through to regex match
  }

  const matches = trimmed.match(SOLANA_MINT_RE) ?? [];
  for (const candidate of matches) {
    if (isValidSolanaPublicKey(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function isValidSolanaPublicKey(value: string): boolean {
  try {
    new PublicKey(value);
    return value.length >= 32 && value.length <= 44;
  } catch {
    return false;
  }
}
