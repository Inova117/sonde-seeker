import type { Token2022ExtensionSummary } from '../types.js';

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
 * walking the raw Type-Length-Value (TLV) extension buffer starting at byte offset 166.
 * Zero reliance on RPC `jsonParsed` plugins or third-party indexers.
 */
export function parseRawSplMintAccount(data: Uint8Array): DecodedRawMintAccount | null {
  if (data.length < 82) return null;

  const mintAuthOption = readU32LE(data, 0);
  const mintAuthority = mintAuthOption === 1 ? encodeBase58(data.subarray(4, 36)) : null;
  const supplyRaw = readU64LEBigInt(data, 36).toString();
  const decimals = data[44]!;
  const isInitialized = data[45]! !== 0;
  const freezeAuthOption = readU32LE(data, 46);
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
    rawExtensionNames: [],
    rawExtensionTypes: [],
  };

  // Token-2022 TLV extensions begin at byte 166 after byte 165 AccountType === 1 (Mint)
  if (data.length > 166 && data[165] === 1) {
    let offset = 166;
    while (offset + 4 <= data.length) {
      const extType = readU16LE(data, offset);
      const extLen = readU16LE(data, offset + 2);
      offset += 4;
      if (extType === 0 && extLen === 0) break;
      if (offset + extLen > data.length) break;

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
          if (body.length >= 108) {
            const olderMax = readU64LEBigInt(body, 80);
            const olderBps = readU16LE(body, 88);
            const newerMax = readU64LEBigInt(body, 98);
            const newerBps = readU16LE(body, 106);
            const bps = newerBps > 0 ? newerBps : olderBps;
            const maxFee = newerBps > 0 ? newerMax : olderMax;
            if (bps > 0) {
              summary.hasTransferFee = true;
              summary.transferFeeBps = bps;
              summary.maxTransferFeeRaw = maxFee.toString();
            }
          }
          break;
        }
        case 3: {
          // MintCloseAuthority (32 bytes)
          const closeAuth = decodeOptionalPubkey(body, 0);
          if (closeAuth) {
            summary.hasMintCloseAuthority = true;
            summary.mintCloseAuthority = closeAuth;
          }
          break;
        }
        case 4: {
          // ConfidentialTransferMint (65 bytes)
          summary.hasConfidentialTransfer = true;
          break;
        }
        case 5: {
          // DefaultAccountState (1 byte: 0=Uninitialized, 1=Initialized, 2=Frozen)
          if (body.length >= 1 && body[0] === 2) {
            summary.defaultAccountStateFrozen = true;
          }
          break;
        }
        case 9: {
          // NonTransferable (0 bytes)
          summary.isNonTransferable = true;
          break;
        }
        case 12: {
          // PermanentDelegate (32 bytes)
          const delegate = decodeOptionalPubkey(body, 0);
          if (delegate) {
            summary.hasPermanentDelegate = true;
            summary.permanentDelegateAddress = delegate;
          }
          break;
        }
        case 14: {
          // TransferHook (64 bytes: 0..31 authority, 32..63 programId)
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

  return {
    mintAuthority,
    supplyRaw,
    decimals,
    isInitialized,
    freezeAuthority,
    token2022Extensions: summary,
  };
}
