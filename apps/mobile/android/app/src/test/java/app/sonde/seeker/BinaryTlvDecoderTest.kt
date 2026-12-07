package app.sonde.seeker

import app.sonde.seeker.data.BinaryTlvDecoder
import app.sonde.seeker.data.SondeRepository
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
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
        includePermanentDelegate: Boolean = true,
        includeDefaultFrozen: Boolean = false
    ): ByteArray {
        val feeLen = 108
        val pdLen = if (includePermanentDelegate) 36 else 0
        val frozenLen = if (includeDefaultFrozen) 5 else 0
        val total = 166 + 4 + feeLen + pdLen + frozenLen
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
            offset += 32
        }

        if (includeDefaultFrozen) {
            // Extension 5: DefaultAccountState (type=5, len=1, state=2 Frozen)
            writeU16Le(buf, offset, 5)
            writeU16Le(buf, offset + 2, 1)
            buf[offset + 4] = 2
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
    fun rejectsMalformed83To165ByteToken2022MintLayout() {
        val malformed = ByteArray(120)
        malformed[44] = 6
        val info = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = malformed,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = 700L
        )
        assertFalse(info.tlvVerified)
        assertTrue(info.tlvTruncated)
        assertEquals("UNAVAILABLE", info.transferFeeStatus)
    }

    @Test
    fun selectsEpochAwareTransferFeeAndMarksUnknownEpochUnavailable() {
        val buf = buildTransferFeeMintBuffer(
            olderEpoch = 500L,
            olderBps = 250,
            newerEpoch = 700L,
            newerBps = 500,
            includePermanentDelegate = true,
            includeDefaultFrozen = true
        )

        val beforeNewer = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = buf,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = 650L
        )
        assertTrue(beforeNewer.tlvVerified)
        assertEquals("VERIFIED", beforeNewer.transferFeeStatus)
        assertEquals(250, beforeNewer.transferFeeBps)
        assertEquals(500L, beforeNewer.activeTransferFeeEpoch)
        assertNotNull(beforeNewer.permanentDelegate)
        assertTrue(beforeNewer.defaultAccountStateFrozen)

        val atNewer = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = buf,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = 705L
        )
        assertTrue(atNewer.tlvVerified)
        assertEquals("VERIFIED", atNewer.transferFeeStatus)
        assertEquals(500, atNewer.transferFeeBps)
        assertEquals(700L, atNewer.activeTransferFeeEpoch)

        // Unknown cluster epoch MUST mark transferFeeStatus = UNAVAILABLE and tlvVerified = false!
        val unknownEpoch = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = buf,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = null
        )
        assertFalse(unknownEpoch.tlvVerified)
        assertEquals("UNAVAILABLE", unknownEpoch.transferFeeStatus)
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
        val truncated = full.copyOf(220)
        val info = BinaryTlvDecoder.decodeRawSplMint(
            rawBytes = truncated,
            ownerProgramId = BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID,
            currentEpoch = 705L
        )
        assertFalse(info.tlvVerified)
        assertTrue(info.tlvTruncated)
    }

    @Test
    fun classifiesJupiterErrorsStrictlyFromJsonCodes() {
        assertEquals(
            "no_route",
            SondeRepository.classifyJupiterError(
                400,
                """{"error":"Could not find any route","errorCode":"COULD_NOT_FIND_ANY_ROUTE"}"""
            )
        )
        assertEquals(
            "no_route",
            SondeRepository.classifyJupiterError(
                400,
                """{"error":"Token is not tradable","errorCode":"TOKEN_NOT_TRADABLE"}"""
            )
        )
        // Generic HTTP 400/404/429/500 without explicit no-route JSON code MUST be upstream_error!
        assertEquals(
            "upstream_error",
            SondeRepository.classifyJupiterError(400, """{"error":"Invalid parameter"}""")
        )
        assertEquals(
            "upstream_error",
            SondeRepository.classifyJupiterError(404, "<html>Not Found</html>")
        )
        assertEquals(
            "upstream_error",
            SondeRepository.classifyJupiterError(429, "Rate limited")
        )
    }

    @Test
    fun requiresLiteralJsonErrNullAndIncludesHopFeesInRouteFingerprint() {
        val literalNull = SondeRepository.parseStrictSimulationResponse(
            """{"jsonrpc":"2.0","result":{"context":{"slot":1},"value":{"err":null,"logs":[]}},"id":1}"""
        )
        assertTrue(literalNull.verifiedErrNull)
        assertEquals("ok", literalNull.status)

        // Missing "err" key MUST NEVER be treated as verified!
        val missingErr = SondeRepository.parseStrictSimulationResponse(
            """{"jsonrpc":"2.0","result":{"context":{"slot":1},"value":{"logs":[]}},"id":1}"""
        )
        assertFalse(missingErr.verifiedErrNull)
        assertEquals("MISSING_SIMULATION_ERR_FIELD", missingErr.errorText)

        // Per-hop feeAmount & feeMint must alter canonical routeFingerprint
        val q1 = Json.parseToJsonElement(
            """{"inputMint":"SOL","outputMint":"JUP","inAmount":"100","outAmount":"200","otherAmountThreshold":"197","slippageBps":150,"routePlan":[{"swapInfo":{"ammKey":"AMM1","label":"Raydium","inputMint":"SOL","outputMint":"JUP","inAmount":"100","outAmount":"200","feeAmount":"5","feeMint":"SOL"},"percent":100}]}"""
        ).jsonObject
        val q2 = Json.parseToJsonElement(
            """{"inputMint":"SOL","outputMint":"JUP","inAmount":"100","outAmount":"200","otherAmountThreshold":"197","slippageBps":150,"routePlan":[{"swapInfo":{"ammKey":"AMM1","label":"Raydium","inputMint":"SOL","outputMint":"JUP","inAmount":"100","outAmount":"200","feeAmount":"9","feeMint":"SOL"},"percent":100}]}"""
        ).jsonObject
        assertNotEquals(
            SondeRepository.computeRouteFingerprint(q1),
            SondeRepository.computeRouteFingerprint(q2)
        )
    }
}
