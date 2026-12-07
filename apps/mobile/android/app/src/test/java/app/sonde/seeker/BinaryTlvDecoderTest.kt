package app.sonde.seeker

import app.sonde.seeker.data.BinaryTlvDecoder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class BinaryTlvDecoderTest {

    private fun writeU16Le(buf: ByteArray, offset: Int, value: Int) {
        buf[offset] = (value and 0xFF).toByte()
        buf[offset + 1] = ((value ushr 8) and 0xFF).toByte()
    }

    private fun writeU64Le(buf: ByteArray, offset: Int, value: Long) {
        val bb = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN).putLong(value)
        System.arraycopy(bb.array(), 0, buf, offset, 8)
    }

    private fun buildTransferFeeMintBuffer(
        olderEpoch: Long,
        olderBps: Int,
        newerEpoch: Long,
        newerBps: Int,
        includePermanentDelegate: Boolean = true
    ): ByteArray {
        val feeLen = 108
        val pdLen = if (includePermanentDelegate) 36 else 0
        val total = 166 + 4 + feeLen + pdLen
        val buf = ByteArray(total)
        buf[44] = 6 // decimals
        buf[165] = 1 // AccountType::Mint

        var offset = 166
        // Extension 1: TransferFeeConfig (type=1, len=108)
        writeU16Le(buf, offset, 1)
        writeU16Le(buf, offset + 2, feeLen)
        offset += 4
        writeU64Le(buf, offset + 72, olderEpoch)
        writeU16Le(buf, offset + 88, olderBps)
        writeU64Le(buf, offset + 90, newerEpoch)
        writeU16Le(buf, offset + 106, newerBps)
        offset += feeLen

        if (includePermanentDelegate) {
            // Extension 12: PermanentDelegate (type=12, len=32)
            writeU16Le(buf, offset, 12)
            writeU16Le(buf, offset + 2, 32)
            offset += 4
            buf[offset] = 7
            buf[offset + 31] = 9
        }
        return buf
    }

    @Test
    fun rejectsUnrecognizedOwnerProgram() {
        val buf = ByteArray(82)
        val info = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = buf,
            ownerProgramId = "11111111111111111111111111111111",
            currentEpoch = 700L
        )
        assertFalse(info.tlvVerified)
        assertEquals("unknown", info.tokenStandard)
        assertTrue(info.warnings.any { it.contains("Unrecognized mint owner") })
    }

    @Test
    fun selectsEpochAwareTransferFeeAndDecodesPermanentDelegate() {
        val buf = buildTransferFeeMintBuffer(
            olderEpoch = 500L,
            olderBps = 250,
            newerEpoch = 700L,
            newerBps = 500,
            includePermanentDelegate = true
        )

        val beforeNewer = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = buf,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = 650L
        )
        assertTrue(beforeNewer.tlvVerified)
        assertFalse(beforeNewer.tlvTruncated)
        assertEquals(250, beforeNewer.transferFeeBps)
        assertEquals(500L, beforeNewer.activeTransferFeeEpoch)
        assertNotNull(beforeNewer.permanentDelegate)

        val atNewer = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = buf,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = 705L
        )
        assertTrue(atNewer.tlvVerified)
        assertEquals(500, atNewer.transferFeeBps)
        assertEquals(700L, atNewer.activeTransferFeeEpoch)
    }

    @Test
    fun rejectsTruncatedTlvAsUnverified() {
        val full = buildTransferFeeMintBuffer(
            olderEpoch = 500L,
            olderBps = 100,
            newerEpoch = 700L,
            newerBps = 500,
            includePermanentDelegate = false
        )
        // Truncate midway through TransferFeeConfig body
        val truncated = full.copyOf(220)
        val info = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = truncated,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = 705L
        )
        assertFalse(info.tlvVerified)
        assertTrue(info.tlvTruncated)
    }
}
