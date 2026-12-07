package app.sonde.seeker.data

import java.math.BigInteger
import java.nio.ByteBuffer
import java.nio.ByteOrder

object BinaryTlvDecoder {
    const val SPL_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
    const val TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"

    private const val BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    private const val ACCOUNT_TYPE_OFFSET = 165
    private const val TLV_START_OFFSET = 166
    private const val ACCOUNT_TYPE_MINT = 1

    // Official SPL Token-2022 ExtensionType discriminators (spl-token-2022/src/extension/mod.rs)
    private const val EXT_TRANSFER_FEE_CONFIG = 1
    private const val EXT_MINT_CLOSE_AUTHORITY = 3
    private const val EXT_DEFAULT_ACCOUNT_STATE = 5
    private const val EXT_NON_TRANSFERABLE = 9
    private const val EXT_PERMANENT_DELEGATE = 12
    private const val EXT_TRANSFER_HOOK = 14

    fun encodeBase58(input: ByteArray): String {
        if (input.isEmpty()) return ""
        var zeros = 0
        while (zeros < input.size && input[zeros].toInt() == 0) {
            zeros++
        }
        var value = BigInteger(1, input)
        val base = BigInteger.valueOf(58)
        val chars = StringBuilder()
        while (value > BigInteger.ZERO) {
            val divRem = value.divideAndRemainder(base)
            value = divRem[0]
            chars.append(BASE58_ALPHABET[divRem[1].toInt()])
        }
        repeat(zeros) { chars.append('1') }
        return chars.reverse().toString()
    }

    private fun readU16Le(bytes: ByteArray, offset: Int): Int {
        return (bytes[offset].toInt() and 0xFF) or
            ((bytes[offset + 1].toInt() and 0xFF) shl 8)
    }

    private fun readU32Le(bytes: ByteArray, offset: Int): Long {
        return ByteBuffer.wrap(bytes, offset, 4).order(ByteOrder.LITTLE_ENDIAN).int.toLong() and 0xFFFFFFFFL
    }

    private fun readU64Le(bytes: ByteArray, offset: Int): Long {
        return ByteBuffer.wrap(bytes, offset, 8).order(ByteOrder.LITTLE_ENDIAN).long
    }

    private fun isZero32(bytes: ByteArray, offset: Int): Boolean {
        for (i in 0 until 32) {
            if (bytes[offset + i].toInt() != 0) return false
        }
        return true
    }

    private fun readPubkey(bytes: ByteArray, offset: Int): String? {
        if (offset + 32 > bytes.size) return null
        if (isZero32(bytes, offset)) return null
        return encodeBase58(bytes.copyOfRange(offset, offset + 32))
    }

    fun decodeRawSplMint(
        rawBytes: ByteArray,
        ownerProgramId: String,
        currentEpoch: Long?
    ): Token2022TlvInfo {
        val warnings = mutableListOf<String>()

        if (ownerProgramId != SPL_TOKEN_PROGRAM_ID && ownerProgramId != TOKEN_2022_PROGRAM_ID) {
            return Token2022TlvInfo(
                ownerProgramId = ownerProgramId,
                tokenStandard = "unknown",
                decimals = 0,
                mintAuthority = null,
                freezeAuthority = null,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                transferFeeStatus = "UNAVAILABLE",
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = false,
                tlvTruncated = false,
                extensionNames = emptyList(),
                warnings = listOf("Unrecognized mint owner program ($ownerProgramId); rejected.")
            )
        }

        val tokenStandard = if (ownerProgramId == TOKEN_2022_PROGRAM_ID) "token-2022" else "spl-legacy"

        if (rawBytes.size < 82) {
            return Token2022TlvInfo(
                ownerProgramId = ownerProgramId,
                tokenStandard = tokenStandard,
                decimals = 0,
                mintAuthority = null,
                freezeAuthority = null,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                transferFeeStatus = "UNAVAILABLE",
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = false,
                tlvTruncated = true,
                extensionNames = emptyList(),
                warnings = listOf("Truncated SPL Mint account (${rawBytes.size} bytes < 82 bytes).")
            )
        }

        val mintAuthOpt = readU32Le(rawBytes, 0)
        val freezeAuthOpt = readU32Le(rawBytes, 46)
        if ((mintAuthOpt != 0L && mintAuthOpt != 1L) || (freezeAuthOpt != 0L && freezeAuthOpt != 1L)) {
            return Token2022TlvInfo(
                ownerProgramId = ownerProgramId,
                tokenStandard = tokenStandard,
                decimals = 0,
                mintAuthority = null,
                freezeAuthority = null,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                transferFeeStatus = "UNAVAILABLE",
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = false,
                tlvTruncated = true,
                extensionNames = emptyList(),
                warnings = listOf("Invalid COption tag in SPL Mint binary layout.")
            )
        }

        val mintAuthority = if (mintAuthOpt == 1L) readPubkey(rawBytes, 4) else null
        val decimals = rawBytes[44].toInt() and 0xFF
        val freezeAuthority = if (freezeAuthOpt == 1L) readPubkey(rawBytes, 50) else null

        if (mintAuthority != null) {
            warnings.add("Active Mint Authority can inflate supply.")
        }
        if (freezeAuthority != null) {
            warnings.add("Active Freeze Authority can freeze token accounts.")
        }

        // Plain 82-byte mint (either classic SPL or extension-free Token-2022)
        if (rawBytes.size == 82) {
            return Token2022TlvInfo(
                ownerProgramId = ownerProgramId,
                tokenStandard = tokenStandard,
                decimals = decimals,
                mintAuthority = mintAuthority,
                freezeAuthority = freezeAuthority,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                transferFeeStatus = "NONE",
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = true,
                tlvTruncated = false,
                extensionNames = emptyList(),
                warnings = warnings
            )
        }

        // Fail-closed: reject malformed 83..165 byte mint buffers (NEVER mark verified: true!)
        if (rawBytes.size < TLV_START_OFFSET) {
            warnings.add("Malformed mint layout (${rawBytes.size} bytes in 83..165 range); cannot verify extensions.")
            return Token2022TlvInfo(
                ownerProgramId = ownerProgramId,
                tokenStandard = tokenStandard,
                decimals = decimals,
                mintAuthority = mintAuthority,
                freezeAuthority = freezeAuthority,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                transferFeeStatus = "UNAVAILABLE",
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = false,
                tlvTruncated = true,
                extensionNames = emptyList(),
                warnings = warnings
            )
        }

        // Legacy SPL mint should never carry Token-2022 TLV payload beyond 82 bytes
        if (tokenStandard == "spl-legacy") {
            warnings.add("Unexpected trailing bytes on spl-legacy mint (${rawBytes.size} bytes).")
            return Token2022TlvInfo(
                ownerProgramId = ownerProgramId,
                tokenStandard = tokenStandard,
                decimals = decimals,
                mintAuthority = mintAuthority,
                freezeAuthority = freezeAuthority,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                transferFeeStatus = "NONE",
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = false,
                tlvTruncated = true,
                extensionNames = emptyList(),
                warnings = warnings
            )
        }

        val accountType = rawBytes[ACCOUNT_TYPE_OFFSET].toInt() and 0xFF
        if (accountType != ACCOUNT_TYPE_MINT) {
            warnings.add("Unexpected Token-2022 accountType byte ($accountType != 1).")
            return Token2022TlvInfo(
                ownerProgramId = ownerProgramId,
                tokenStandard = tokenStandard,
                decimals = decimals,
                mintAuthority = mintAuthority,
                freezeAuthority = freezeAuthority,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                transferFeeStatus = "UNAVAILABLE",
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = false,
                tlvTruncated = true,
                extensionNames = emptyList(),
                warnings = warnings
            )
        }

        var permanentDelegate: String? = null
        var transferHookProgramId: String? = null
        var transferFeeBps = 0
        var transferFeeStatus = "NONE"
        var activeTransferFeeEpoch: Long? = null
        var newerTransferFeeEpoch: Long? = null
        var isNonTransferable = false
        var defaultAccountStateFrozen = false
        var tlvTruncated = false
        var feeEpochUnknown = false
        val extensionNames = mutableListOf<String>()

        var offset = TLV_START_OFFSET
        while (offset < rawBytes.size) {
            if (offset + 4 > rawBytes.size) {
                var allZero = true
                for (i in offset until rawBytes.size) {
                    if (rawBytes[i].toInt() != 0) {
                        allZero = false
                        break
                    }
                }
                if (!allZero) {
                    tlvTruncated = true
                    warnings.add("Truncated Token-2022 TLV header at byte $offset.")
                }
                break
            }

            val extType = readU16Le(rawBytes, offset)
            val extLen = readU16Le(rawBytes, offset + 2)
            offset += 4

            if (extType == 0 && extLen == 0) {
                break
            }

            if (offset + extLen > rawBytes.size) {
                tlvTruncated = true
                warnings.add("Truncated Token-2022 TLV body for type $extType (expected $extLen bytes).")
                break
            }

            when (extType) {
                EXT_TRANSFER_FEE_CONFIG -> {
                    extensionNames.add("TransferFeeConfig")
                    if (extLen >= 108) {
                        val olderEpoch = readU64Le(rawBytes, offset + 72)
                        val olderBps = readU16Le(rawBytes, offset + 88)
                        val newerEpoch = readU64Le(rawBytes, offset + 90)
                        val newerBps = readU16Le(rawBytes, offset + 106)
                        newerTransferFeeEpoch = newerEpoch

                        if (currentEpoch == null) {
                            // Fail-closed: NEVER silently treat olderTransferFee as active when cluster epoch is unknown!
                            if (olderBps == newerBps && newerEpoch == 0L) {
                                transferFeeStatus = "VERIFIED"
                                transferFeeBps = newerBps
                                activeTransferFeeEpoch = 0L
                            } else {
                                transferFeeStatus = "UNAVAILABLE"
                                feeEpochUnknown = true
                                transferFeeBps = maxOf(olderBps, newerBps)
                                activeTransferFeeEpoch = null
                                warnings.add("Cluster epoch unavailable; cannot determine active Token-2022 TransferFee schedule (older=$olderBps bps, newer=$newerBps bps @ epoch $newerEpoch).")
                            }
                        } else {
                            val useNewer = currentEpoch >= newerEpoch
                            transferFeeStatus = "VERIFIED"
                            transferFeeBps = if (useNewer) newerBps else olderBps
                            activeTransferFeeEpoch = if (useNewer) newerEpoch else olderEpoch
                            if (transferFeeBps > 0) {
                                val pct = "%.2f".format(transferFeeBps / 100.0)
                                warnings.add("Active Token-2022 TransferFee: $transferFeeBps bps ($pct%) at epoch $currentEpoch.")
                            }
                        }
                    } else {
                        tlvTruncated = true
                        transferFeeStatus = "UNAVAILABLE"
                        warnings.add("Malformed TransferFeeConfig extension ($extLen bytes < 108).")
                    }
                }

                EXT_MINT_CLOSE_AUTHORITY -> {
                    extensionNames.add("MintCloseAuthority")
                }

                EXT_DEFAULT_ACCOUNT_STATE -> {
                    extensionNames.add("DefaultAccountState")
                    if (extLen >= 1) {
                        if ((rawBytes[offset].toInt() and 0xFF) == 2) {
                            defaultAccountStateFrozen = true
                            warnings.add("DefaultAccountState is FROZEN; new wallets cannot transfer.")
                        }
                    } else {
                        tlvTruncated = true
                        warnings.add("Truncated DefaultAccountState extension.")
                    }
                }

                EXT_NON_TRANSFERABLE -> {
                    extensionNames.add("NonTransferable")
                    isNonTransferable = true
                    warnings.add("NonTransferable (soulbound) Token-2022 mint.")
                }

                EXT_PERMANENT_DELEGATE -> {
                    extensionNames.add("PermanentDelegate")
                    if (extLen >= 32) {
                        permanentDelegate = readPubkey(rawBytes, offset)
                        if (permanentDelegate != null) {
                            warnings.add("PermanentDelegate can burn/seize tokens from any wallet.")
                        }
                    } else {
                        tlvTruncated = true
                        warnings.add("Truncated PermanentDelegate extension.")
                    }
                }

                EXT_TRANSFER_HOOK -> {
                    extensionNames.add("TransferHook")
                    if (extLen >= 64) {
                        transferHookProgramId = readPubkey(rawBytes, offset + 32)
                        if (transferHookProgramId != null) {
                            warnings.add("Custom TransferHook program executes on every transfer.")
                        }
                    } else {
                        tlvTruncated = true
                        warnings.add("Truncated TransferHook extension.")
                    }
                }

                else -> {
                    extensionNames.add("Ext#$extType")
                }
            }

            offset += extLen
        }

        return Token2022TlvInfo(
            ownerProgramId = ownerProgramId,
            tokenStandard = tokenStandard,
            decimals = decimals,
            mintAuthority = mintAuthority,
            freezeAuthority = freezeAuthority,
            permanentDelegate = permanentDelegate,
            transferHookProgramId = transferHookProgramId,
            transferFeeBps = transferFeeBps,
            transferFeeStatus = transferFeeStatus,
            activeTransferFeeEpoch = activeTransferFeeEpoch,
            newerTransferFeeEpoch = newerTransferFeeEpoch,
            clusterEpochUsed = currentEpoch,
            isNonTransferable = isNonTransferable,
            defaultAccountStateFrozen = defaultAccountStateFrozen,
            tlvVerified = !tlvTruncated && !feeEpochUnknown,
            tlvTruncated = tlvTruncated,
            extensionNames = extensionNames,
            warnings = warnings
        )
    }
}
