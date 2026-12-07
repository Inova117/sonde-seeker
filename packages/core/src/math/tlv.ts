import {
  SPL_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  type Token2022ExtensionSummary,
} from '../types.js';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/**
 * Pure zero-dependency Base58 encoder for raw 32-byte Solana public keys.
 */
export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) {
    zeros += 1;
  }

  const digits: number[] = [0];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j]! << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }

  let out = '1'.repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i--) {
    out += BASE58_ALPHABET[digits[i]!]!;
  }
  return out;
}

function isAllZero(bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 0) return false;
  }
  return true;
}

function readU16LE(data: Uint8Array, offset: number): number {
  return data[offset]! | (data[offset + 1]! << 8);
}

function readU32LE(data: Uint8Array, offset: number): number {
  return (
    (data[offset]! |
      (data[offset + 1]! << 8) |
      (data[offset + 2]! << 16) |
      (data[offset + 3]! << 24)) >>>
    0
  );
}

function readU64LEBigInt(data: Uint8Array, offset: number): bigint {
  let result = 0n;
  for (let i = 7; i >= 0; i--) {
    result = (result << 8n) | BigInt(data[offset + i]!);
  }
  return result;
}

function decodeOptionalPubkey(data: Uint8Array, offset: number): string | null {
  if (offset + 32 > data.length) return null;
  const slice = data.subarray(offset, offset + 32);
  if (isAllZero(slice)) return null;
  return encodeBase58(slice);
}

/**
 * Official SPL Token-2022 ExtensionType discriminators (spl-token-2022/src/extension/mod.rs).
 */
const EXTENSION_TYPE_NAMES: Record<number, string> = {
  1: 'transferFeeConfig',
  2: 'transferFeeAmount',
  3: 'mintCloseAuthority',
  4: 'confidentialTransferMint',
  5: 'defaultAccountState',
  6: 'immutableOwner',
  7: 'memoTransfer',
  8: 'nonTransferableAccount',
  9: 'nonTransferable',
  10: 'interestBearingConfig',
  11: 'cpiGuard',
  12: 'permanentDelegate',
  13: 'confidentialTransferFeeAmount',
  14: 'transferHook',
  15: 'transferHookAccount',
  16: 'confidentialTransferFeeConfig',
  17: 'metadataPointer',
  18: 'metadataPointer',
  19: 'tokenMetadata',
  20: 'groupPointer',
  21: 'tokenGroup',
  22: 'groupMemberPointer',
  23: 'tokenGroupMember',
  24: 'confidentialMintBurn',
  25: 'scaledUiAmount',
  26: 'pausable',
};

export interface RawMintDecodeOptions {
  /** Account owner program ID from Solana RPC; if supplied, must match SPL Token or Token-2022. */
  ownerProgramId?: string | null;
  /** Current live Solana cluster epoch (`getEpochInfo().epoch`) for TransferFeeConfig epoch selection. */
  currentEpoch?: number | null;
}

export interface DecodedRawMintAccount {
  mintAuthority: string | null;
  supplyRaw: string;
  decimals: number;
  isInitialized: boolean;
  freezeAuthority: string | null;
  token2022Extensions: Token2022ExtensionSummary;
}

/**
 * Directly parses raw binary Solana SPL Token (82B) & Token-2022 Mint account data,
 * enforcing recognized token program ownership, epoch-aware TransferFeeConfig selection,
 * and strict TLV truncation detection (never stamps truncated/partial TLV parses as verified).
 */
export function parseRawSplMintAccount(
  data: Uint8Array,
  options: RawMintDecodeOptions = {}
): DecodedRawMintAccount | null {
  if (
    options.ownerProgramId !== undefined &&
    options.ownerProgramId !== SPL_TOKEN_PROGRAM_ID &&
    options.ownerProgramId !== TOKEN_2022_PROGRAM_ID
  ) {
    return null;
  }

  if (data.length < 82) return null;

  const mintAuthOption = readU32LE(data, 0);
  if (mintAuthOption !== 0 && mintAuthOption !== 1) return null;
  const freezeAuthOption = readU32LE(data, 46);
  if (freezeAuthOption !== 0 && freezeAuthOption !== 1) return null;

  const mintAuthority = mintAuthOption === 1 ? encodeBase58(data.subarray(4, 36)) : null;
  const supplyRaw = readU64LEBigInt(data, 36).toString();
  const decimals = data[44]!;
  const isInitialized = data[45]! !== 0;
  const freezeAuthority = freezeAuthOption === 1 ? encodeBase58(data.subarray(50, 82)) : null;

  const summary: Token2022ExtensionSummary = {
    hasTransferFee: false,
    transferFeeBps: 0,
    maxTransferFeeRaw: null,
    hasPermanentDelegate: false,
    permanentDelegateAddress: null,
    isNonTransferable: false,
    defaultAccountStateFrozen: false,
    hasTransferHook: false,
    transferHookProgramId: null,
    hasMintCloseAuthority: false,
    mintCloseAuthority: null,
    hasConfidentialTransfer: false,
    tlvVerified: true,
    tlvTruncated: false,
    transferFeeStatus: 'NONE',
    activeTransferFeeEpoch: null,
    newerTransferFeeEpoch: null,
    clusterEpochUsed:
      typeof options.currentEpoch === 'number' && Number.isFinite(options.currentEpoch)
        ? options.currentEpoch
        : null,
    rawExtensionNames: [],
    rawExtensionTypes: [],
  };

  // Validate Token-2022 padding / AccountType boundary strictly
  if (data.length > 82 && data.length < 166) {
    summary.tlvVerified = false;
    summary.tlvTruncated = true;
  } else if (data.length >= 166) {
    if (data[165] !== 1) {
      summary.tlvVerified = false;
      summary.tlvTruncated = true;
    } else {
      let offset = 166;
      while (offset < data.length) {
        if (offset + 4 > data.length) {
          // Trailing non-zero partial header means truncated TLV buffer
          const trailingNonZero = !isAllZero(data.subarray(offset));
          if (trailingNonZero) {
            summary.tlvVerified = false;
            summary.tlvTruncated = true;
          }
          break;
        }

        const extType = readU16LE(data, offset);
        const extLen = readU16LE(data, offset + 2);
        offset += 4;

        if (extType === 0 && extLen === 0) {
          break;
        }
        if (offset + extLen > data.length) {
          summary.tlvVerified = false;
          summary.tlvTruncated = true;
          break;
        }

        const body = data.subarray(offset, offset + extLen);
        offset += extLen;

        summary.rawExtensionTypes!.push(extType);
        summary.rawExtensionNames.push(EXTENSION_TYPE_NAMES[extType] ?? `extension_${extType}`);

        switch (extType) {
          case 1: {
            // TransferFeeConfig (108 bytes):
            // 0..31 configAuth, 32..63 withdrawAuth, 64..71 withheld,
            // 72..89 olderFee (epoch u64, maxFee u64, bps u16),
            // 90..107 newerFee (epoch u64, maxFee u64, bps u16)
            if (body.length < 108) {
              summary.tlvVerified = false;
              summary.tlvTruncated = true;
              break;
            }
            const olderEpoch = readU64LEBigInt(body, 72);
            const olderMax = readU64LEBigInt(body, 80);
            const olderBps = readU16LE(body, 88);
            const newerEpoch = readU64LEBigInt(body, 90);
            const newerMax = readU64LEBigInt(body, 98);
            const newerBps = readU16LE(body, 106);

            summary.newerTransferFeeEpoch = newerEpoch.toString();

            // Fail-closed: if cluster epoch is missing and fee schedules differ (or newerEpoch > 0),
            // mark transferFeeStatus = UNAVAILABLE & tlvVerified = false (NEVER silently pick older!).
            if (typeof summary.clusterEpochUsed !== 'number') {
              if (olderBps === newerBps && newerEpoch === 0n) {
                summary.transferFeeStatus = 'VERIFIED';
                summary.activeTransferFeeEpoch = '0';
                if (newerBps > 0) {
                  summary.hasTransferFee = true;
                  summary.transferFeeBps = newerBps;
                  summary.maxTransferFeeRaw = newerMax.toString();
                }
              } else {
                summary.transferFeeStatus = 'UNAVAILABLE';
                summary.tlvVerified = false;
                summary.activeTransferFeeEpoch = null;
                summary.hasTransferFee = false;
                summary.transferFeeBps = 0;
                summary.maxTransferFeeRaw = null;
              }
              break;
            }

            // Epoch-aware selection: use newerTransferFee ONLY when live cluster epoch >= newerEpoch
            const useNewer = BigInt(summary.clusterEpochUsed) >= newerEpoch;
            const activeEpoch = useNewer ? newerEpoch : olderEpoch;
            const activeBps = useNewer ? newerBps : olderBps;
            const activeMax = useNewer ? newerMax : olderMax;

            summary.transferFeeStatus = 'VERIFIED';
            summary.activeTransferFeeEpoch = activeEpoch.toString();
            if (activeBps > 0) {
              summary.hasTransferFee = true;
              summary.transferFeeBps = activeBps;
              summary.maxTransferFeeRaw = activeMax.toString();
            }
            break;
          }
          case 3: {
            if (body.length < 32) {
              summary.tlvVerified = false;
              summary.tlvTruncated = true;
              break;
            }
            const closeAuth = decodeOptionalPubkey(body, 0);
            if (closeAuth) {
              summary.hasMintCloseAuthority = true;
              summary.mintCloseAuthority = closeAuth;
            }
            break;
          }
          case 4: {
            if (body.length < 65) {
              summary.tlvVerified = false;
              summary.tlvTruncated = true;
              break;
            }
            summary.hasConfidentialTransfer = true;
            break;
          }
          case 5: {
            if (body.length < 1) {
              summary.tlvVerified = false;
              summary.tlvTruncated = true;
              break;
            }
            if (body[0] === 2) {
              summary.defaultAccountStateFrozen = true;
            }
            break;
          }
          case 9: {
            summary.isNonTransferable = true;
            break;
          }
          case 12: {
            if (body.length < 32) {
              summary.tlvVerified = false;
              summary.tlvTruncated = true;
              break;
            }
            const delegate = decodeOptionalPubkey(body, 0);
            if (delegate) {
              summary.hasPermanentDelegate = true;
              summary.permanentDelegateAddress = delegate;
            }
            break;
          }
          case 14: {
            if (body.length < 64) {
              summary.tlvVerified = false;
              summary.tlvTruncated = true;
              break;
            }
            const programId = decodeOptionalPubkey(body, 32);
            if (programId) {
              summary.hasTransferHook = true;
              summary.transferHookProgramId = programId;
            }
            break;
          }
          default:
            break;
        }
      }
    }
  }

  return {
    mintAuthority,
    supplyRaw,
    decimals,
    isInitialized,
    freezeAuthority,
    token2022Extensions: summary,
  };
}
