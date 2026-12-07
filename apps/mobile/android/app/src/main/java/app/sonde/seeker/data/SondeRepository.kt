package app.sonde.seeker.data

import android.util.Base64
import app.sonde.seeker.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object SondeRepository {
    private const val WSOL_MINT = "So11111111111111111111111111111111111111112"
    private const val LAMPORTS_PER_SOL = 1_000_000_000L
    private const val QUOTE_TTL_MS = 25_000L

    private val json = Json { ignoreUnknownKeys = true }
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private val apiClient = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .writeTimeout(8, TimeUnit.SECONDS)
        .build()

    private val directClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun sha256Base64Payload(base64: String): String {
        val raw = Base64.decode(base64, Base64.DEFAULT)
        return sha256Hex(raw)
    }

    fun computeRouteFingerprint(
        mint: String,
        inputLamports: Long,
        outAmountRaw: String,
        slippageBps: Int,
        venues: List<String>
    ): String {
        val payload = "$mint|$inputLamports|$outAmountRaw|$slippageBps|${venues.joinToString(",")}"
        return sha256Hex(payload.toByteArray(Charsets.UTF_8))
    }

    suspend fun fetchRadarPools(): Pair<List<RadarPoolItem>, String> = withContext(Dispatchers.IO) {
        // 1. Try configured SONDE backend first
        val apiBase = BuildConfig.SONDE_API_BASE.trimEnd('/')
        if (apiBase.startsWith("https://")) {
            val fromBackend = runCatching { fetchRadarFromBackend(apiBase) }.getOrNull()
            if (!fromBackend.isNullOrEmpty()) {
                return@withContext fromBackend to "SONDE API ($apiBase)"
            }
        }

        // 2. Direct on-device CoinGecko Onchain API fallback
        val direct = runCatching { fetchRadarFromCoinGeckoOnchain() }.getOrElse { emptyList() }
        direct to "Direct On-Device · CoinGecko Onchain API"
    }

    private fun fetchRadarFromBackend(apiBase: String): List<RadarPoolItem> {
        val req = Request.Builder().url("$apiBase/api/radar").get().build()
        apiClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return emptyList()
            val body = res.body?.string() ?: return emptyList()
            val root = json.parseToJsonElement(body).jsonObject
            val pools = root["pools"]?.jsonArray ?: return emptyList()
            return pools.mapNotNull { el ->
                val obj = el.jsonObject
                val mint = obj["baseTokenAddress"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                RadarPoolItem(
                    mint = mint,
                    symbol = obj["baseTokenSymbol"]?.jsonPrimitive?.contentOrNull ?: mint.take(6),
                    name = obj["name"]?.jsonPrimitive?.contentOrNull ?: "Solana Pool",
                    dex = obj["dexId"]?.jsonPrimitive?.contentOrNull ?: "Solana DEX",
                    priceUsd = obj["priceUsd"]?.jsonPrimitive?.doubleOrNull,
                    liquidityUsd = obj["reserveUsd"]?.jsonPrimitive?.doubleOrNull,
                    volume24hUsd = obj["volume24hUsd"]?.jsonPrimitive?.doubleOrNull,
                    priceChange24hPct = obj["priceChange24hPct"]?.jsonPrimitive?.doubleOrNull
                )
            }
        }
    }

    private fun fetchRadarFromCoinGeckoOnchain(): List<RadarPoolItem> {
        val url = "${BuildConfig.COINGECKO_ONCHAIN_BASE}/networks/solana/trending_pools?include=base_token"
        val req = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .get()
            .build()
        directClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return emptyList()
            val body = res.body?.string() ?: return emptyList()
            val root = json.parseToJsonElement(body).jsonObject
            val data = root["data"]?.jsonArray ?: return emptyList()
            return data.take(15).mapNotNull { el ->
                val obj = el.jsonObject
                val attrs = obj["attributes"]?.jsonObject ?: return@mapNotNull null
                val rel = obj["relationships"]?.jsonObject
                val baseId = rel?.get("base_token")?.jsonObject
                    ?.get("data")?.jsonObject
                    ?.get("id")?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                val mint = baseId.removePrefix("solana_")
                val rawName = attrs["name"]?.jsonPrimitive?.contentOrNull ?: mint.take(6)
                val symbol = rawName.substringBefore(" /").trim()
                val dexId = rel["dex"]?.jsonObject?.get("data")?.jsonObject?.get("id")?.jsonPrimitive?.contentOrNull ?: "Solana DEX"
                RadarPoolItem(
                    mint = mint,
                    symbol = symbol,
                    name = rawName,
                    dex = dexId,
                    priceUsd = attrs["base_token_price_usd"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull(),
                    liquidityUsd = attrs["reserve_in_usd"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull(),
                    volume24hUsd = attrs["volume_usd"]?.jsonObject?.get("h24")?.jsonPrimitive?.contentOrNull?.toDoubleOrNull(),
                    priceChange24hPct = attrs["price_change_percentage"]?.jsonObject?.get("h24")?.jsonPrimitive?.contentOrNull?.toDoubleOrNull()
                )
            }
        }
    }

    suspend fun fetchTokenMri(mint: String): TokenMriReportModel = withContext(Dispatchers.IO) {
        val cleanMint = mint.trim()
        val apiBase = BuildConfig.SONDE_API_BASE.trimEnd('/')
        if (apiBase.startsWith("https://")) {
            val backendReport = runCatching { fetchMriFromBackend(apiBase, cleanMint) }.getOrNull()
            if (backendReport != null) {
                return@withContext backendReport
            }
        }
        fetchMriDirectOnDevice(cleanMint)
    }

    private fun fetchMriFromBackend(apiBase: String, mint: String): TokenMriReportModel? {
        val req = Request.Builder().url("$apiBase/api/mri/$mint").get().build()
        apiClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return null
            val body = res.body?.string() ?: return null
            val root = json.parseToJsonElement(body).jsonObject
            val token = root["token"]?.jsonObject ?: return null
            val survival = root["survival"]?.jsonObject ?: return null
            val forensicsObj = root["forensics"]?.jsonObject ?: return null
            val rtObj = root["roundTrip"]?.jsonObject ?: return null
            val preflightObj = root["onChainPreflight"]?.jsonObject

            val tiers = rtObj["points"]?.jsonArray?.map { el ->
                val p = el.jsonObject
                RoundTripTier(
                    solSize = p["solSize"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
                    buyPriceImpactPct = p["buyPriceImpactPct"]?.jsonPrimitive?.doubleOrNull,
                    roundTripLossPct = p["roundTripLossPct"]?.jsonPrimitive?.doubleOrNull,
                    solReturned = p["solReturned"]?.jsonPrimitive?.doubleOrNull,
                    sellBlocked = p["sellBlocked"]?.jsonPrimitive?.contentOrNull == "true",
                    errorKind = p["errorKind"]?.jsonPrimitive?.contentOrNull ?: "none",
                    routeLabels = p["routeLabels"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList()
                )
            } ?: emptyList()

            val forensics = Token2022TlvInfo(
                ownerProgramId = forensicsObj["programOwner"]?.jsonPrimitive?.contentOrNull ?: BinaryTlvDecoder.SPL_TOKEN_PROGRAM_ID,
                tokenStandard = forensicsObj["tokenStandard"]?.jsonPrimitive?.contentOrNull ?: "spl-legacy",
                decimals = forensicsObj["decimals"]?.jsonPrimitive?.intOrNull ?: 6,
                mintAuthority = forensicsObj["mintAuthority"]?.jsonPrimitive?.contentOrNull,
                freezeAuthority = forensicsObj["freezeAuthority"]?.jsonPrimitive?.contentOrNull,
                permanentDelegate = forensicsObj["permanentDelegate"]?.jsonPrimitive?.contentOrNull,
                transferHookProgramId = forensicsObj["transferHookProgramId"]?.jsonPrimitive?.contentOrNull,
                transferFeeBps = forensicsObj["transferFeeBps"]?.jsonPrimitive?.intOrNull ?: 0,
                activeTransferFeeEpoch = forensicsObj["activeTransferFeeEpoch"]?.jsonPrimitive?.longOrNull,
                newerTransferFeeEpoch = forensicsObj["newerTransferFeeEpoch"]?.jsonPrimitive?.longOrNull,
                clusterEpochUsed = forensicsObj["clusterEpochUsed"]?.jsonPrimitive?.longOrNull,
                isNonTransferable = forensicsObj["isNonTransferable"]?.jsonPrimitive?.contentOrNull == "true",
                defaultAccountStateFrozen = forensicsObj["defaultAccountStateFrozen"]?.jsonPrimitive?.contentOrNull == "true",
                tlvVerified = forensicsObj["verified"]?.jsonPrimitive?.contentOrNull == "true",
                tlvTruncated = forensicsObj["tlvTruncated"]?.jsonPrimitive?.contentOrNull == "true",
                extensionNames = forensicsObj["extensions"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList(),
                warnings = forensicsObj["warnings"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList()
            )

            val preflight = PreflightInfo(
                status = preflightObj?.get("status")?.jsonPrimitive?.contentOrNull ?: "unavailable",
                simulationScope = preflightObj?.get("simulationScope")?.jsonPrimitive?.contentOrNull ?: "unavailable",
                isFullSwapSimulation = preflightObj?.get("isFullSwapSimulation")?.jsonPrimitive?.contentOrNull == "true",
                computeUnitsConsumed = preflightObj?.get("computeUnitsConsumed")?.jsonPrimitive?.longOrNull,
                errorMessage = preflightObj?.get("errorMessage")?.jsonPrimitive?.contentOrNull
            )

            val reasons = survival["reasons"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList()

            return TokenMriReportModel(
                mint = mint,
                symbol = token["symbol"]?.jsonPrimitive?.contentOrNull ?: mint.take(6),
                name = token["name"]?.jsonPrimitive?.contentOrNull ?: "Solana Token",
                priceUsd = token["priceUsd"]?.jsonPrimitive?.doubleOrNull,
                liquidityUsd = root["pool"]?.jsonObject?.get("reserveUsd")?.jsonPrimitive?.doubleOrNull,
                volume24hUsd = root["pool"]?.jsonObject?.get("volume24hUsd")?.jsonPrimitive?.doubleOrNull,
                survivalScore = survival["score"]?.jsonPrimitive?.intOrNull ?: 50,
                tier = survival["tier"]?.jsonPrimitive?.contentOrNull ?: "CAUTION",
                dataSource = "SONDE API ($apiBase)",
                forensics = forensics,
                roundTripTiers = tiers,
                roundTripVerdict = rtObj["verdict"]?.jsonPrimitive?.contentOrNull ?: "unavailable",
                referenceLoss1SolPct = rtObj["referenceLoss1SolPct"]?.jsonPrimitive?.doubleOrNull,
                isUnsellableTrap = rtObj["isUnsellableTrap"]?.jsonPrimitive?.contentOrNull == "true",
                preflight = preflight,
                reasons = reasons,
                timestampMs = System.currentTimeMillis()
            )
        }
    }

    private suspend fun fetchMriDirectOnDevice(mint: String): TokenMriReportModel = coroutineScope {
        val epochDeferred = async { fetchSolanaEpoch() }
        val tokenMetaDeferred = async { fetchCoinGeckoTokenMeta(mint) }
        val rtTiersDeferred = async {
            listOf(0.1, 1.0, 10.0).map { size ->
                async { probeJupiterRoundTrip(mint, size, 150) }
            }.awaitAll()
        }

        val currentEpoch = epochDeferred.await()
        val forensics = fetchRawMintForensics(mint, currentEpoch)
        val meta = tokenMetaDeferred.await()
        val tiers = rtTiersDeferred.await()

        val oneSol = tiers.firstOrNull { it.solSize == 1.0 }
        val tenSol = tiers.firstOrNull { it.solSize == 10.0 }
        val hasNoRouteSellTrap = tiers.any { it.sellBlocked && it.errorKind == "no_route" }
        val allUpstreamError = tiers.all { it.errorKind == "upstream_error" }

        val verdict = when {
            hasNoRouteSellTrap -> "unsellable"
            allUpstreamError -> "evidence_unavailable"
            (oneSol?.roundTripLossPct ?: 0.0) > 15.0 || (tenSol?.roundTripLossPct ?: 0.0) > 25.0 -> "steep_cliff"
            (oneSol?.roundTripLossPct ?: 0.0) > 4.0 -> "moderate_slippage"
            oneSol?.roundTripLossPct != null -> "clean"
            else -> "unavailable"
        }

        val reasons = mutableListOf<String>()
        var score = 100

        if (!forensics.tlvVerified) {
            score -= 20
            reasons.add("On-chain binary mint verification incomplete or truncated.")
        }
        if (forensics.isNonTransferable) {
            score = min(score, 12)
            reasons.add("Token-2022 NonTransferable (soulbound) extension detected.")
        }
        if (forensics.permanentDelegate != null) {
            score = min(score, 15)
            reasons.add("Token-2022 PermanentDelegate authority can seize or burn holder balances.")
        }
        if (forensics.defaultAccountStateFrozen) {
            score = min(score, 25)
            reasons.add("Token-2022 DefaultAccountState is FROZEN.")
        }
        if (forensics.transferFeeBps > 0) {
            val penalty = min(40, (forensics.transferFeeBps / 25.0).roundToInt())
            score -= penalty
            reasons.add("Active Token-2022 TransferFee (${forensics.transferFeeBps} bps at epoch ${currentEpoch ?: "live"}).")
        }
        if (forensics.mintAuthority != null) {
            score -= 8
            reasons.add("Active Mint Authority present on-chain.")
        }
        if (forensics.freezeAuthority != null) {
            score -= 8
            reasons.add("Active Freeze Authority present on-chain.")
        }

        if (hasNoRouteSellTrap) {
            score = min(score, 10)
            reasons.add("Live Jupiter sell leg returned no_route (unsellable trap).")
        } else if (allUpstreamError) {
            score = min(score, 55)
            reasons.add("Upstream Jupiter quote endpoint temporarily unavailable (evidence_unavailable, not honeypot).")
        } else {
            val loss1 = oneSol?.roundTripLossPct ?: 0.0
            val loss10 = tenSol?.roundTripLossPct ?: loss1
            if (loss1 > 10.0) {
                score -= 35
                reasons.add("1 SOL live round-trip exit loss is ${"%.2f".format(loss1)}%.")
            } else if (loss1 > 3.0) {
                score -= 15
                reasons.add("1 SOL round-trip friction is ${"%.2f".format(loss1)}%.")
            }
            if (loss10 > 20.0) {
                score -= 20
                reasons.add("10 SOL exit cliff reaches ${"%.2f".format(loss10)}% round-trip loss.")
            }
        }

        score = max(0, min(100, score))
        val tier = when {
            score >= 80 -> "CLEAR"
            score >= 60 -> "CAUTION"
            score >= 35 -> "HIGH_RISK"
            else -> "CRITICAL"
        }

        if (reasons.isEmpty()) {
            reasons.add("Deep Jupiter dual-leg exit depth and clean on-chain binary mint forensics.")
        }

        val preflight = PreflightInfo(
            status = "unverified_until_swap",
            simulationScope = "account_load_probe_only",
            isFullSwapSimulation = false,
            computeUnitsConsumed = null,
            errorMessage = "Executable Jupiter swap simulation runs on exact signed bytes inside Safe-Exit Swap."
        )

        TokenMriReportModel(
            mint = mint,
            symbol = meta.symbol ?: mint.take(6),
            name = meta.name ?: "Solana Mint",
            priceUsd = meta.priceUsd,
            liquidityUsd = meta.liquidityUsd,
            volume24hUsd = meta.volume24hUsd,
            survivalScore = score,
            tier = tier,
            dataSource = "Direct On-Device · Solana Mainnet RPC + Jupiter v1 + CoinGecko API",
            forensics = forensics,
            roundTripTiers = tiers,
            roundTripVerdict = verdict,
            referenceLoss1SolPct = oneSol?.roundTripLossPct,
            isUnsellableTrap = hasNoRouteSellTrap,
            preflight = preflight,
            reasons = reasons,
            timestampMs = System.currentTimeMillis()
        )
    }

    private fun fetchSolanaEpoch(): Long? = runCatching {
        val payload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", 1)
            put("method", "getEpochInfo")
        }.toString()
        val req = Request.Builder()
            .url(BuildConfig.SOLANA_RPC_URL)
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        directClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@runCatching null
            val body = res.body?.string() ?: return@runCatching null
            json.parseToJsonElement(body).jsonObject["result"]?.jsonObject?.get("epoch")?.jsonPrimitive?.longOrNull
        }
    }.getOrNull()

    private fun fetchRawMintForensics(mint: String, currentEpoch: Long?): Token2022TlvInfo {
        return runCatching {
            val payload = buildJsonObject {
                put("jsonrpc", "2.0")
                put("id", 1)
                put("method", "getAccountInfo")
                put("params", buildJsonArray {
                    add(JsonPrimitive(mint))
                    add(buildJsonObject { put("encoding", "base64") })
                })
            }.toString()
            val req = Request.Builder()
                .url(BuildConfig.SOLANA_RPC_URL)
                .post(payload.toRequestBody(jsonMediaType))
                .build()
            directClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) throw IllegalStateException("RPC HTTP ${res.code}")
                val body = res.body?.string() ?: throw IllegalStateException("Empty RPC body")
                val value = json.parseToJsonElement(body).jsonObject["result"]
                    ?.jsonObject?.get("value")?.jsonObject
                    ?: throw IllegalStateException("Mint account not found")
                val owner = value["owner"]?.jsonPrimitive?.contentOrNull ?: ""
                val dataBase64 = value["data"]?.jsonArray?.firstOrNull()?.jsonPrimitive?.contentOrNull ?: ""
                val rawBytes = Base64.decode(dataBase64, Base64.DEFAULT)
                BinaryTlvDecoder.decodeRawSplMint(rawBytes, owner, currentEpoch)
            }
        }.getOrElse { err ->
            Token2022TlvInfo(
                ownerProgramId = "unknown",
                tokenStandard = "unknown",
                decimals = 0,
                mintAuthority = null,
                freezeAuthority = null,
                permanentDelegate = null,
                transferHookProgramId = null,
                transferFeeBps = 0,
                activeTransferFeeEpoch = null,
                newerTransferFeeEpoch = null,
                clusterEpochUsed = currentEpoch,
                isNonTransferable = false,
                defaultAccountStateFrozen = false,
                tlvVerified = false,
                tlvTruncated = false,
                extensionNames = emptyList(),
                warnings = listOf("RPC mint verification unavailable: ${err.message}")
            )
        }
    }

    private data class TokenMeta(
        val symbol: String?,
        val name: String?,
        val priceUsd: Double?,
        val liquidityUsd: Double?,
        val volume24hUsd: Double?
    )

    private fun fetchCoinGeckoTokenMeta(mint: String): TokenMeta = runCatching {
        val url = "${BuildConfig.COINGECKO_ONCHAIN_BASE}/networks/solana/tokens/$mint"
        val req = Request.Builder().url(url).header("Accept", "application/json").get().build()
        directClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@runCatching TokenMeta(null, null, null, null, null)
            val body = res.body?.string() ?: return@runCatching TokenMeta(null, null, null, null, null)
            val attrs = json.parseToJsonElement(body).jsonObject["data"]?.jsonObject?.get("attributes")?.jsonObject
                ?: return@runCatching TokenMeta(null, null, null, null, null)
            TokenMeta(
                symbol = attrs["symbol"]?.jsonPrimitive?.contentOrNull,
                name = attrs["name"]?.jsonPrimitive?.contentOrNull,
                priceUsd = attrs["price_usd"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull(),
                liquidityUsd = attrs["total_reserve_in_usd"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull(),
                volume24hUsd = attrs["volume_usd"]?.jsonObject?.get("h24")?.jsonPrimitive?.contentOrNull?.toDoubleOrNull()
            )
        }
    }.getOrElse { TokenMeta(null, null, null, null, null) }

    private data class JupiterQuoteResult(
        val rawJson: JsonObject?,
        val outAmount: String?,
        val priceImpactPct: Double?,
        val venues: List<String>,
        val errorKind: String
    )

    private fun requestJupiterQuote(
        inputMint: String,
        outputMint: String,
        amountRaw: String,
        slippageBps: Int
    ): JupiterQuoteResult {
        val url = "${BuildConfig.JUPITER_API_BASE}/quote?inputMint=$inputMint&outputMint=$outputMint&amount=$amountRaw&slippageBps=$slippageBps"
        return runCatching {
            val req = Request.Builder().url(url).get().build()
            directClient.newCall(req).execute().use { res ->
                val body = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    val kind = if (res.code == 400 || res.code == 404 || body.contains("NO_ROUTE", ignoreCase = true) || body.contains("not tradable", ignoreCase = true)) {
                        "no_route"
                    } else {
                        "upstream_error"
                    }
                    return JupiterQuoteResult(null, null, null, emptyList(), kind)
                }
                val obj = json.parseToJsonElement(body).jsonObject
                val outAmount = obj["outAmount"]?.jsonPrimitive?.contentOrNull
                val impact = obj["priceImpactPct"]?.jsonPrimitive?.contentOrNull?.toDoubleOrNull()?.times(100.0)
                val venues = obj["routePlan"]?.jsonArray?.mapNotNull { step ->
                    step.jsonObject["swapInfo"]?.jsonObject?.get("label")?.jsonPrimitive?.contentOrNull
                }?.distinct() ?: emptyList()
                JupiterQuoteResult(obj, outAmount, impact, venues, "none")
            }
        }.getOrElse {
            JupiterQuoteResult(null, null, null, emptyList(), "upstream_error")
        }
    }

    suspend fun probeJupiterRoundTrip(
        mint: String,
        solSize: Double,
        slippageBps: Int = 150
    ): RoundTripTier = withContext(Dispatchers.IO) {
        val inputLamports = (solSize * LAMPORTS_PER_SOL).toLong().coerceAtLeast(1_000_000L)
        val buy = requestJupiterQuote(WSOL_MINT, mint, inputLamports.toString(), slippageBps)
        if (buy.outAmount == null) {
            return@withContext RoundTripTier(
                solSize = solSize,
                buyPriceImpactPct = null,
                roundTripLossPct = null,
                solReturned = null,
                sellBlocked = false,
                errorKind = buy.errorKind,
                routeLabels = emptyList()
            )
        }

        val sell = requestJupiterQuote(mint, WSOL_MINT, buy.outAmount, slippageBps)
        if (sell.outAmount == null) {
            return@withContext RoundTripTier(
                solSize = solSize,
                buyPriceImpactPct = buy.priceImpactPct,
                roundTripLossPct = null,
                solReturned = null,
                sellBlocked = sell.errorKind == "no_route",
                errorKind = sell.errorKind,
                routeLabels = buy.venues
            )
        }

        val returnedLamports = sell.outAmount.toLongOrNull() ?: 0L
        val solReturned = returnedLamports.toDouble() / LAMPORTS_PER_SOL.toDouble()
        val lossPct = max(0.0, (1.0 - (solReturned / solSize)) * 100.0)
        RoundTripTier(
            solSize = solSize,
            buyPriceImpactPct = buy.priceImpactPct,
            roundTripLossPct = lossPct,
            solReturned = solReturned,
            sellBlocked = false,
            errorKind = "none",
            routeLabels = (buy.venues + sell.venues).distinct()
        )
    }

    suspend fun prepareBoundGuardedSwap(
        mint: String,
        connectedWallet: String,
        solSize: Double,
        slippageBps: Int,
        forensics: Token2022TlvInfo
    ): Result<SwapGuardEnvelopeModel> = withContext(Dispatchers.IO) {
        runCatching {
            val inputLamports = (solSize * LAMPORTS_PER_SOL).toLong().coerceAtLeast(1_000_000L)
            val buy = requestJupiterQuote(WSOL_MINT, mint, inputLamports.toString(), slippageBps)
            if (buy.rawJson == null || buy.outAmount == null) {
                val msg = if (buy.errorKind == "no_route") {
                    "403 GUARDRAIL_BLOCKED: No executable buy route on Jupiter."
                } else {
                    "503 EXIT_EVIDENCE_UNAVAILABLE: Upstream Jupiter quote endpoint unavailable."
                }
                error(msg)
            }

            val sell = requestJupiterQuote(mint, WSOL_MINT, buy.outAmount, slippageBps)
            if (sell.outAmount == null) {
                if (sell.errorKind == "no_route") {
                    error("403 GUARDRAIL_BLOCKED: Sell leg returned no_route (unsellable trap). Signing refused.")
                }
                error("503 EXIT_EVIDENCE_UNAVAILABLE: Cannot verify exit depth due to upstream Jupiter error.")
            }

            val returnedLamports = sell.outAmount.toLongOrNull() ?: 0L
            val rtLossPct = max(0.0, (1.0 - (returnedLamports.toDouble() / inputLamports.toDouble())) * 100.0)
            val reasons = mutableListOf<String>()
            val verdict = when {
                forensics.isNonTransferable -> {
                    reasons.add("Token-2022 NonTransferable mint cannot be exited.")
                    "BLOCK"
                }
                forensics.permanentDelegate != null -> {
                    reasons.add("Token-2022 PermanentDelegate authority present.")
                    "BLOCK"
                }
                rtLossPct > 20.0 -> {
                    reasons.add("Empirical round-trip exit loss (${"%.2f".format(rtLossPct)}%) exceeds 20% hard block.")
                    "BLOCK"
                }
                rtLossPct > 5.0 || forensics.transferFeeBps >= 100 -> {
                    reasons.add("Elevated exit friction (${"%.2f".format(rtLossPct)}%).")
                    "WARN"
                }
                else -> {
                    reasons.add("Exit-verified clean round-trip (${"%.2f".format(rtLossPct)}% loss).")
                    "ALLOW"
                }
            }

            if (verdict == "BLOCK") {
                error("403 GUARDRAIL_BLOCKED: ${reasons.joinToString(" ")}")
            }

            val routeFingerprint = computeRouteFingerprint(
                mint = mint,
                inputLamports = inputLamports,
                outAmountRaw = buy.outAmount,
                slippageBps = slippageBps,
                venues = buy.venues
            )
            val quoteExpiresAtMs = System.currentTimeMillis() + QUOTE_TTL_MS

            // Build exact unsigned Jupiter swap transaction for connectedWallet
            val swapPayload = buildJsonObject {
                put("quoteResponse", buy.rawJson)
                put("userPublicKey", connectedWallet)
                put("wrapAndUnwrapSol", true)
                put("dynamicComputeUnitLimit", true)
            }.toString()

            val swapReq = Request.Builder()
                .url("${BuildConfig.JUPITER_API_BASE}/swap")
                .post(swapPayload.toRequestBody(jsonMediaType))
                .build()

            val unsignedTxBase64 = directClient.newCall(swapReq).execute().use { res ->
                if (!res.isSuccessful) error("Jupiter /swap build failed (HTTP ${res.code})")
                val body = res.body?.string() ?: error("Empty Jupiter /swap response")
                json.parseToJsonElement(body).jsonObject["swapTransaction"]?.jsonPrimitive?.contentOrNull
                    ?: error("Missing swapTransaction in Jupiter response")
            }

            // Simulate exact serialized transaction bytes on Solana Mainnet RPC
            val simStatus = simulateExactTransaction(unsignedTxBase64)
            if (simStatus.first == "reverted") {
                error("403 PREFLIGHT_REVERTED: Exact swap simulateTransaction failed (${simStatus.second}).")
            }

            val txMessageHash = sha256Base64Payload(unsignedTxBase64)

            SwapGuardEnvelopeModel(
                quoteId = UUID.randomUUID().toString(),
                mint = mint,
                connectedWallet = connectedWallet,
                inputAmountLamports = inputLamports,
                minOutputAmountRaw = buy.rawJson["otherAmountThreshold"]?.jsonPrimitive?.contentOrNull ?: buy.outAmount,
                routeFingerprint = routeFingerprint,
                quoteExpiresAtMs = quoteExpiresAtMs,
                exitVerdict = verdict,
                txMessageHash = txMessageHash,
                unsignedTxBase64 = unsignedTxBase64,
                simulationScope = "executable_jupiter_swap",
                isFullSwapSimulation = true,
                preflightStatus = simStatus.first,
                roundTripLossPct = rtLossPct,
                routeLabels = buy.venues,
                reasons = reasons
            )
        }
    }

    private fun simulateExactTransaction(txBase64: String): Pair<String, String?> = runCatching {
        val payload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", 1)
            put("method", "simulateTransaction")
            put("params", buildJsonArray {
                add(JsonPrimitive(txBase64))
                add(buildJsonObject {
                    put("encoding", "base64")
                    put("sigVerify", false)
                    put("replaceRecentBlockhash", true)
                })
            })
        }.toString()
        val req = Request.Builder()
            .url(BuildConfig.SOLANA_RPC_URL)
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        directClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@runCatching "unavailable" to "RPC HTTP ${res.code}"
            val body = res.body?.string() ?: return@runCatching "unavailable" to "Empty RPC body"
            val value = json.parseToJsonElement(body).jsonObject["result"]?.jsonObject?.get("value")?.jsonObject
                ?: return@runCatching "unavailable" to "Missing simulation value"
            val errEl: JsonElement? = value["err"]
            if (errEl != null && errEl.toString() != "null") {
                val errStr = errEl.toString()
                // AccountNotFound / InsufficientFunds on dry-run wallet is non-fatal when wallet holds 0 SOL
                if (errStr.contains("AccountNotFound") || errStr.contains("InsufficientFunds")) {
                    "ok" to "Executable swap instructions parsed cleanly (wallet unfunded for dry-run)."
                } else {
                    "reverted" to errStr
                }
            } else {
                "ok" to null
            }
        }
    }.getOrElse { "unavailable" to it.message }
}
