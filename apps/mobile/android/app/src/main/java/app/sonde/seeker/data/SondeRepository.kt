package app.sonde.seeker.data

import android.util.Base64
import app.sonde.seeker.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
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

    private val NO_ROUTE_ERROR_CODES = setOf(
        "COULD_NOT_FIND_ANY_ROUTE",
        "TOKEN_NOT_TRADABLE",
        "NO_ROUTES_FOUND",
        "ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT"
    )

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

    /**
     * Canonical SHA-256 routeFingerprint binding EXACT quote parameters AND every hop
     * (ammKey, label, inputMint, outputMint, inAmount, outAmount, percent) plus minOut & slippageBps.
     */
    fun computeRouteFingerprint(quoteJson: JsonObject): String {
        val inputMint = quoteJson["inputMint"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val outputMint = quoteJson["outputMint"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val inAmount = quoteJson["inAmount"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val outAmount = quoteJson["outAmount"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val otherAmountThreshold = quoteJson["otherAmountThreshold"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val slippageBps = quoteJson["slippageBps"]?.jsonPrimitive?.intOrNull ?: 0

        val hopsCanonical = quoteJson["routePlan"]?.jsonArray?.joinToString(";") { step ->
            val obj = step.jsonObject
            val info = obj["swapInfo"]?.jsonObject
            val ammKey = info?.get("ammKey")?.jsonPrimitive?.contentOrNull.orEmpty()
            val label = info?.get("label")?.jsonPrimitive?.contentOrNull.orEmpty()
            val hopInMint = info?.get("inputMint")?.jsonPrimitive?.contentOrNull.orEmpty()
            val hopOutMint = info?.get("outputMint")?.jsonPrimitive?.contentOrNull.orEmpty()
            val hopInAmt = info?.get("inAmount")?.jsonPrimitive?.contentOrNull.orEmpty()
            val hopOutAmt = info?.get("outAmount")?.jsonPrimitive?.contentOrNull.orEmpty()
            val feeAmt = info?.get("feeAmount")?.jsonPrimitive?.contentOrNull.orEmpty()
            val feeMint = info?.get("feeMint")?.jsonPrimitive?.contentOrNull.orEmpty()
            val pct = obj["percent"]?.jsonPrimitive?.intOrNull ?: 100
            "$ammKey|$label|$hopInMint->$hopOutMint|$hopInAmt->$hopOutAmt|$feeAmt@$feeMint|$pct"
        }.orEmpty()

        val canonical = "$inputMint|$outputMint|$inAmount|$outAmount|$otherAmountThreshold|$slippageBps|$hopsCanonical"
        return sha256Hex(canonical.toByteArray(Charsets.UTF_8))
    }

    fun extractReadableRouteHops(quoteJson: JsonObject): List<String> {
        return quoteJson["routePlan"]?.jsonArray?.mapNotNull { step ->
            val info = step.jsonObject["swapInfo"]?.jsonObject ?: return@mapNotNull null
            val label = info["label"]?.jsonPrimitive?.contentOrNull ?: "AMM"
            val amm = info["ammKey"]?.jsonPrimitive?.contentOrNull?.take(6).orEmpty()
            val inM = info["inputMint"]?.jsonPrimitive?.contentOrNull?.take(4).orEmpty()
            val outM = info["outputMint"]?.jsonPrimitive?.contentOrNull?.take(4).orEmpty()
            "$label ($amm): $inM…→$outM…"
        } ?: emptyList()
    }

    /**
     * Classifies Jupiter HTTP error responses strictly from Jupiter's JSON error body.
     * NEVER treats generic HTTP 400/404/5xx upstream failures as `no_route` / honeypot!
     */
    fun classifyJupiterError(httpCode: Int, responseBody: String): String {
        if (httpCode == 429 || httpCode >= 500) return "upstream_error"
        val parsed = runCatching { json.parseToJsonElement(responseBody).jsonObject }.getOrNull()
            ?: return "upstream_error"
        val errorCode = parsed["errorCode"]?.jsonPrimitive?.contentOrNull?.uppercase().orEmpty()
        val errorText = parsed["error"]?.jsonPrimitive?.contentOrNull?.uppercase().orEmpty()
        if (errorCode in NO_ROUTE_ERROR_CODES) return "no_route"
        if (
            errorText.contains("COULD_NOT_FIND_ANY_ROUTE") ||
            errorText.contains("COULD NOT FIND ANY ROUTE") ||
            errorText.contains("TOKEN IS NOT TRADABLE") ||
            errorText.contains("NO ROUTES FOUND")
        ) {
            return "no_route"
        }
        return "upstream_error"
    }

    suspend fun fetchRadarPools(): Pair<List<RadarPoolItem>, String> = withContext(Dispatchers.IO) {
        val apiBase = BuildConfig.SONDE_API_BASE.trimEnd('/')
        if (apiBase.startsWith("https://")) {
            val fromBackend = runCatching { fetchRadarFromBackend(apiBase) }.getOrNull()
            if (!fromBackend.isNullOrEmpty()) {
                return@withContext fromBackend to "SONDE API ($apiBase)"
            }
        }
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
                    solSize = p["sizeSol"]?.jsonPrimitive?.doubleOrNull ?: p["solSize"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
                    buyPriceImpactPct = p["buyPriceImpactPct"]?.jsonPrimitive?.doubleOrNull,
                    roundTripLossPct = p["roundTripLossPct"]?.jsonPrimitive?.doubleOrNull,
                    solReturned = p["solReturned"]?.jsonPrimitive?.doubleOrNull,
                    sellBlocked = p["sellBlocked"]?.jsonPrimitive?.contentOrNull == "true",
                    errorKind = p["errorKind"]?.jsonPrimitive?.contentOrNull ?: "none",
                    routeLabels = p["routeLabels"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList()
                )
            } ?: emptyList()

            val feeBps = forensicsObj["transferFeeBps"]?.jsonPrimitive?.intOrNull ?: 0
            val forensics = Token2022TlvInfo(
                ownerProgramId = forensicsObj["programOwner"]?.jsonPrimitive?.contentOrNull ?: BinaryTlvDecoder.SPL_TOKEN_PROGRAM_ID,
                tokenStandard = forensicsObj["tokenStandard"]?.jsonPrimitive?.contentOrNull ?: "spl-legacy",
                decimals = forensicsObj["decimals"]?.jsonPrimitive?.intOrNull ?: 6,
                mintAuthority = forensicsObj["mintAuthority"]?.jsonPrimitive?.contentOrNull,
                freezeAuthority = forensicsObj["freezeAuthority"]?.jsonPrimitive?.contentOrNull,
                permanentDelegate = forensicsObj["permanentDelegate"]?.jsonPrimitive?.contentOrNull,
                transferHookProgramId = forensicsObj["transferHookProgramId"]?.jsonPrimitive?.contentOrNull,
                transferFeeBps = feeBps,
                transferFeeStatus = if (feeBps > 0) "VERIFIED" else "NONE",
                activeTransferFeeEpoch = forensicsObj["activeTransferFeeEpoch"]?.jsonPrimitive?.longOrNull,
                newerTransferFeeEpoch = forensicsObj["newerTransferFeeEpoch"]?.jsonPrimitive?.longOrNull,
                clusterEpochUsed = forensicsObj["clusterEpochUsed"]?.jsonPrimitive?.longOrNull,
                isNonTransferable = forensicsObj["isNonTransferable"]?.jsonPrimitive?.contentOrNull == "true",
                defaultAccountStateFrozen = forensicsObj["defaultAccountStateFrozen"]?.jsonPrimitive?.contentOrNull == "true",
                tlvVerified = forensicsObj["tlvVerified"]?.jsonPrimitive?.contentOrNull == "true" || forensicsObj["rpcVerified"]?.jsonPrimitive?.contentOrNull == "true",
                tlvTruncated = forensicsObj["tlvTruncated"]?.jsonPrimitive?.contentOrNull == "true",
                extensionNames = forensicsObj["extensions"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList(),
                warnings = forensicsObj["warnings"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: emptyList()
            )

            val preflight = PreflightInfo(
                status = preflightObj?.get("status")?.jsonPrimitive?.contentOrNull ?: "unavailable",
                simulationScope = preflightObj?.get("simulationScope")?.jsonPrimitive?.contentOrNull ?: "unavailable",
                isFullSwapSimulation = preflightObj?.get("isFullSwapSimulation")?.jsonPrimitive?.contentOrNull == "true",
                computeUnitsConsumed = preflightObj?.get("unitsConsumed")?.jsonPrimitive?.longOrNull,
                errorMessage = preflightObj?.get("programError")?.jsonPrimitive?.contentOrNull
            )

            val reasons = survival["flags"]?.jsonArray?.mapNotNull {
                it.jsonObject["title"]?.jsonPrimitive?.contentOrNull
            } ?: emptyList()

            return TokenMriReportModel(
                mint = mint,
                symbol = token["symbol"]?.jsonPrimitive?.contentOrNull ?: mint.take(6),
                name = token["name"]?.jsonPrimitive?.contentOrNull ?: "Solana Token",
                priceUsd = token["priceUsd"]?.jsonPrimitive?.doubleOrNull,
                liquidityUsd = root["liquidity"]?.jsonObject?.get("totalLiquidityUsd")?.jsonPrimitive?.doubleOrNull,
                volume24hUsd = token["volume24hUsd"]?.jsonPrimitive?.doubleOrNull,
                survivalScore = survival["score"]?.jsonPrimitive?.intOrNull ?: 50,
                tier = survival["verdict"]?.jsonPrimitive?.contentOrNull ?: "CAUTION",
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
            score -= 25
            reasons.add("On-chain binary mint verification incomplete, malformed, or epoch-unverified.")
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
        if (forensics.transferFeeStatus == "UNAVAILABLE") {
            score -= 20
            reasons.add("Token-2022 TransferFee schedule detected, but cluster epoch unavailable (UNAVAILABLE).")
        } else if (forensics.transferFeeBps > 0) {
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
            reasons.add("Live Jupiter sell leg returned explicit no_route trap.")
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
            score >= 35 -> "HAZARD"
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
            errorMessage = "Executable Jupiter swap simulation (err: null, original blockhash) runs inside Safe-Exit Swap."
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

    suspend fun fetchWalletExitMri(walletAddress: String): WalletMriReportModel = withContext(Dispatchers.IO) {
        val cleanAddr = walletAddress.trim()
        val apiBase = BuildConfig.SONDE_API_BASE.trimEnd('/')
        if (apiBase.startsWith("https://")) {
            val fromBackend = runCatching { fetchWalletMriFromBackend(apiBase, cleanAddr) }.getOrNull()
            if (fromBackend != null) return@withContext fromBackend
        }
        fetchWalletMriDirectOnDevice(cleanAddr)
    }

    private fun fetchWalletMriFromBackend(apiBase: String, walletAddress: String): WalletMriReportModel? {
        val req = Request.Builder().url("$apiBase/api/wallet/$walletAddress/mri").get().build()
        apiClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return null
            val body = res.body?.string() ?: return null
            val root = json.parseToJsonElement(body).jsonObject
            val positions = root["positions"]?.jsonArray?.mapNotNull { el ->
                val p = el.jsonObject
                val mint = p["mint"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                val priceUsd = p["priceUsd"]?.jsonPrimitive?.doubleOrNull
                val rawPaper = p["paperValueUsd"]?.jsonPrimitive?.doubleOrNull
                val paper: Double? = if (priceUsd == null && (rawPaper == null || rawPaper <= 0.0)) null else rawPaper
                val real = p["realExitValueUsd"]?.jsonPrimitive?.doubleOrNull
                val haircut = p["exitHaircutPct"]?.jsonPrimitive?.doubleOrNull
                    ?: p["haircutPct"]?.jsonPrimitive?.doubleOrNull
                val riskLevel = p["riskLevel"]?.jsonPrimitive?.contentOrNull
                    ?: p["status"]?.jsonPrimitive?.contentOrNull
                    ?: "illiquid"
                WalletPositionItem(
                    mint = mint,
                    symbol = p["symbol"]?.jsonPrimitive?.contentOrNull ?: mint.take(6),
                    tokenStandard = p["tokenStandard"]?.jsonPrimitive?.contentOrNull ?: "spl-token",
                    uiAmount = p["uiAmount"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
                    paperValueUsd = paper,
                    realExitValueUsd = real,
                    realExitSolReturned = p["exitSolReturned"]?.jsonPrimitive?.doubleOrNull,
                    haircutPct = haircut,
                    status = riskLevel
                )
            } ?: emptyList()

            val totalAccounts = root["totalTokenAccounts"]?.jsonPrimitive?.intOrNull
                ?: root["totalSplAccountCount"]?.jsonPrimitive?.intOrNull
                ?: positions.size
            val scannedAccounts = root["scannedCount"]?.jsonPrimitive?.intOrNull
                ?: root["inspectedPositionCount"]?.jsonPrimitive?.intOrNull
                ?: positions.size
            val unpriced = root["unpricedCount"]?.jsonPrimitive?.intOrNull
                ?: positions.count { it.paperValueUsd == null }

            return WalletMriReportModel(
                walletAddress = walletAddress,
                solanaSlot = root["solanaSlot"]?.jsonPrimitive?.longOrNull,
                nativeSolBalance = root["nativeSolBalance"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
                nativeSolValueUsd = root["nativeSolValueUsd"]?.jsonPrimitive?.doubleOrNull,
                totalPaperValueUsd = root["totalPaperValueUsd"]?.jsonPrimitive?.doubleOrNull,
                totalRealExitValueUsd = root["totalRealExitValueUsd"]?.jsonPrimitive?.doubleOrNull,
                usdPricingUnavailable = root["solPriceUsd"]?.jsonPrimitive?.doubleOrNull == null,
                portfolioHaircutPct = root["portfolioHaircutPct"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
                hiddenExitHaircutUsd = root["hiddenExitHaircutUsd"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
                healthScore = root["portfolioHealthScore"]?.jsonPrimitive?.intOrNull ?: 50,
                toxicCount = root["toxicPositionsCount"]?.jsonPrimitive?.intOrNull ?: 0,
                illiquidCount = positions.count { it.status == "illiquid" },
                totalTokenAccounts = totalAccounts,
                scannedTokenAccounts = scannedAccounts,
                unpricedCount = unpriced,
                unquotedExitCount = positions.count { it.realExitValueUsd == null },
                dataSource = "SONDE API ($apiBase)",
                positions = positions
            )
        }
    }

    private suspend fun fetchWalletMriDirectOnDevice(walletAddress: String): WalletMriReportModel = coroutineScope {
        // NEVER substitute a hardcoded $60 SOL price when live SOL/USD is unavailable!
        val solPriceDeferred = async { fetchCoinGeckoTokenMeta(WSOL_MINT).priceUsd }
        val balDeferred = async { fetchSolBalanceWithSlot(walletAddress) }
        val splDeferred = async { fetchTokenHoldingsByProgram(walletAddress, BinaryTlvDecoder.SPL_TOKEN_PROGRAM_ID, "spl-token") }
        val t22Deferred = async { fetchTokenHoldingsByProgram(walletAddress, BinaryTlvDecoder.TOKEN_2022_PROGRAM_ID, "token-2022") }

        val solPriceUsd: Double? = solPriceDeferred.await()?.takeIf { it > 0.0 }
        val usdUnavailable = solPriceUsd == null
        val (slot, solBal) = balDeferred.await()
        val nativeSolUsd: Double? = solPriceUsd?.let { solBal * it }
        val allDiscovered = splDeferred.await() + t22Deferred.await()
        val maxOnDeviceBatch = 15
        val toEvaluate = allDiscovered.take(maxOnDeviceBatch)

        val evaluated = toEvaluate.map { raw ->
            async {
                val meta = fetchCoinGeckoTokenMeta(raw.mint)
                val paperUsd: Double? = meta.priceUsd?.let { it * raw.uiAmount }
                val sellQuote = requestJupiterQuote(raw.mint, WSOL_MINT, raw.amountRaw, 200)
                val realSolReturned: Double? = when {
                    sellQuote.outAmount != null -> sellQuote.outAmount.toLongOrNull()?.let { lamports ->
                        lamports.toDouble() / LAMPORTS_PER_SOL.toDouble()
                    }
                    sellQuote.errorKind == "no_route" -> 0.0
                    else -> null
                }
                val realUsd: Double? = when {
                    realSolReturned != null && solPriceUsd != null -> realSolReturned * solPriceUsd
                    sellQuote.errorKind == "no_route" -> 0.0
                    else -> null
                }

                val haircutPct: Double? = when {
                    paperUsd != null && paperUsd > 0.01 && realUsd != null ->
                        max(0.0, ((paperUsd - realUsd) / paperUsd) * 100.0)
                    sellQuote.errorKind == "no_route" -> 100.0
                    else -> null
                }

                val status = when {
                    sellQuote.errorKind == "upstream_error" -> "unquoted"
                    sellQuote.errorKind == "no_route" -> "illiquid"
                    paperUsd == null && realSolReturned != null -> "unpriced"
                    (haircutPct ?: 0.0) >= 25.0 -> "hazard"
                    realSolReturned != null -> "clean"
                    else -> "unquoted"
                }
                WalletPositionItem(
                    mint = raw.mint,
                    symbol = meta.symbol ?: raw.mint.take(6),
                    tokenStandard = raw.standard,
                    uiAmount = raw.uiAmount,
                    paperValueUsd = paperUsd,
                    realExitValueUsd = realUsd,
                    realExitSolReturned = realSolReturned,
                    haircutPct = haircutPct,
                    status = status
                )
            }
        }.awaitAll().sortedByDescending { max(it.paperValueUsd ?: 0.0, it.realExitValueUsd ?: it.realExitSolReturned ?: 0.0) }

        val pricedPositions = evaluated.filter { it.paperValueUsd != null && it.realExitValueUsd != null }
        val totalPaper: Double? = nativeSolUsd?.let { it + pricedPositions.sumOf { p -> p.paperValueUsd ?: 0.0 } }
        val totalReal: Double? = nativeSolUsd?.let { it + pricedPositions.sumOf { p -> p.realExitValueUsd ?: 0.0 } }
        val hiddenUsd = if (totalPaper != null && totalReal != null) max(0.0, totalPaper - totalReal) else 0.0
        val portfolioHaircutPct = if (totalPaper != null && totalPaper > 0.01) (hiddenUsd / totalPaper) * 100.0 else 0.0
        val illiquidCount = evaluated.count { it.status == "illiquid" }
        val toxicCount = evaluated.count { it.status == "toxic" }
        val unpricedCount = evaluated.count { it.paperValueUsd == null }
        val unquotedExitCount = evaluated.count { it.realExitSolReturned == null }
        val health = max(0, min(100, (100 - portfolioHaircutPct * 1.6 - toxicCount * 15 - illiquidCount * 3).roundToInt()))

        WalletMriReportModel(
            walletAddress = walletAddress,
            solanaSlot = slot,
            nativeSolBalance = solBal,
            nativeSolValueUsd = nativeSolUsd,
            totalPaperValueUsd = totalPaper,
            totalRealExitValueUsd = totalReal,
            usdPricingUnavailable = usdUnavailable,
            portfolioHaircutPct = portfolioHaircutPct,
            hiddenExitHaircutUsd = hiddenUsd,
            healthScore = health,
            toxicCount = toxicCount,
            illiquidCount = illiquidCount,
            totalTokenAccounts = allDiscovered.size,
            scannedTokenAccounts = evaluated.size,
            unpricedCount = unpricedCount,
            unquotedExitCount = unquotedExitCount,
            dataSource = "Direct On-Device · Solana Mainnet RPC + Jupiter v1 + CoinGecko API",
            positions = evaluated
        )
    }

    private data class RawHolding(
        val mint: String,
        val standard: String,
        val amountRaw: String,
        val uiAmount: Double
    )

    private fun fetchSolBalanceWithSlot(walletAddress: String): Pair<Long?, Double> = runCatching {
        val payload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", 1)
            put("method", "getBalance")
            put("params", buildJsonArray {
                add(JsonPrimitive(walletAddress))
                add(buildJsonObject { put("commitment", "confirmed") })
            })
        }.toString()
        val req = Request.Builder().url(BuildConfig.SOLANA_RPC_URL).post(payload.toRequestBody(jsonMediaType)).build()
        directClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@runCatching null to 0.0
            val result = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject["result"]?.jsonObject
            val slot = result?.get("context")?.jsonObject?.get("slot")?.jsonPrimitive?.longOrNull
            val lamports = result?.get("value")?.jsonPrimitive?.longOrNull ?: 0L
            slot to (lamports.toDouble() / LAMPORTS_PER_SOL.toDouble())
        }
    }.getOrElse { null to 0.0 }

    private fun fetchTokenHoldingsByProgram(walletAddress: String, programId: String, standard: String): List<RawHolding> = runCatching {
        val payload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", 1)
            put("method", "getTokenAccountsByOwner")
            put("params", buildJsonArray {
                add(JsonPrimitive(walletAddress))
                add(buildJsonObject { put("programId", programId) })
                add(buildJsonObject { put("encoding", "jsonParsed") })
            })
        }.toString()
        val req = Request.Builder().url(BuildConfig.SOLANA_RPC_URL).post(payload.toRequestBody(jsonMediaType)).build()
        directClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return@runCatching emptyList()
            val arr = json.parseToJsonElement(res.body?.string().orEmpty()).jsonObject["result"]
                ?.jsonObject?.get("value")?.jsonArray ?: return@runCatching emptyList()
            arr.mapNotNull { item ->
                val info = item.jsonObject["account"]?.jsonObject?.get("data")?.jsonObject
                    ?.get("parsed")?.jsonObject?.get("info")?.jsonObject ?: return@mapNotNull null
                val mint = info["mint"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                val amtObj = info["tokenAmount"]?.jsonObject ?: return@mapNotNull null
                val raw = amtObj["amount"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                val ui = amtObj["uiAmount"]?.jsonPrimitive?.doubleOrNull ?: 0.0
                if (raw == "0" || ui <= 0.0) return@mapNotNull null
                RawHolding(mint = mint, standard = standard, amountRaw = raw, uiAmount = ui)
            }
        }
    }.getOrElse { emptyList() }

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
                transferFeeStatus = "UNAVAILABLE",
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
                    val kind = classifyJupiterError(res.code, body)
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

    /**
     * Fail-closed bound swap preparation:
     * 1. Obtains FRESH owner-checked binary mint custody at signing time (never trusts stale UI state).
     * 2. Hard-blocks unverified custody, unknown TransferFee epoch, DefaultAccountState=Frozen,
     *    NonTransferable, PermanentDelegate, unsellable traps, or >=20% exit loss.
     * 3. Computes full-hop canonical routeFingerprint.
     * 4. Simulates exact serialized swap bytes with ORIGINAL blockhash (`replaceRecentBlockhash = false`)
     *    and REQUIRES explicit `err == null` for wallet-bound signing!
     */
    suspend fun prepareBoundGuardedSwap(
        mint: String,
        connectedWallet: String?,
        solSize: Double,
        slippageBps: Int
    ): Result<SwapGuardEnvelopeModel> = withContext(Dispatchers.IO) {
        runCatching {
            val isPreviewOnly = connectedWallet.isNullOrBlank()
            val signerWallet = connectedWallet?.takeIf { it.isNotBlank() }
                ?: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY"

            // Step A: Fresh owner-checked custody evidence at signing time (fail-closed!)
            val liveEpoch = fetchSolanaEpoch()
            val freshCustody = fetchRawMintForensics(mint, liveEpoch)
            if (!freshCustody.tlvVerified) {
                error("503 CUSTODY_UNVERIFIED: Fresh on-chain mint verification failed or truncated (${freshCustody.warnings.firstOrNull() ?: "unverified"}). Signing refused.")
            }
            if (freshCustody.transferFeeStatus == "UNAVAILABLE") {
                error("503 FEE_EPOCH_UNAVAILABLE: Active Token-2022 TransferFee schedule could not be verified for current epoch. Signing refused.")
            }
            if (freshCustody.defaultAccountStateFrozen) {
                error("403 GUARDRAIL_BLOCKED: Token-2022 DefaultAccountState is FROZEN. Signing refused.")
            }
            if (freshCustody.isNonTransferable) {
                error("403 GUARDRAIL_BLOCKED: Token-2022 NonTransferable mint cannot be exited. Signing refused.")
            }
            if (freshCustody.permanentDelegate != null) {
                error("403 GUARDRAIL_BLOCKED: Token-2022 PermanentDelegate authority active. Signing refused.")
            }

            // Step B: Live dual-leg Jupiter exit evidence
            val inputLamports = (solSize * LAMPORTS_PER_SOL).toLong().coerceAtLeast(1_000_000L)
            val buy = requestJupiterQuote(WSOL_MINT, mint, inputLamports.toString(), slippageBps)
            if (buy.rawJson == null || buy.outAmount == null) {
                if (buy.errorKind == "no_route") {
                    error("403 GUARDRAIL_BLOCKED: No executable buy route on Jupiter.")
                }
                error("503 EXIT_EVIDENCE_UNAVAILABLE: Upstream Jupiter quote endpoint unavailable.")
            }

            val sell = requestJupiterQuote(mint, WSOL_MINT, buy.outAmount, slippageBps)
            if (sell.outAmount == null) {
                if (sell.errorKind == "no_route") {
                    error("403 GUARDRAIL_BLOCKED: Sell leg returned explicit no_route trap. Signing refused.")
                }
                error("503 EXIT_EVIDENCE_UNAVAILABLE: Cannot verify exit depth due to upstream Jupiter error.")
            }

            val returnedLamports = sell.outAmount.toLongOrNull() ?: 0L
            val rtLossPct = max(0.0, (1.0 - (returnedLamports.toDouble() / inputLamports.toDouble())) * 100.0)
            val reasons = mutableListOf<String>()
            val verdict = when {
                rtLossPct > 20.0 -> {
                    reasons.add("Empirical round-trip exit loss (${"%.2f".format(rtLossPct)}%) exceeds 20% hard block.")
                    "BLOCK"
                }
                rtLossPct > 5.0 || freshCustody.transferFeeBps >= 100 -> {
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

            val routeFingerprint = computeRouteFingerprint(buy.rawJson)
            val routeHops = extractReadableRouteHops(buy.rawJson)
            val quoteExpiresAtMs = System.currentTimeMillis() + QUOTE_TTL_MS

            // Step C: Build exact unsigned VersionedTransaction for signerWallet
            val swapPayload = buildJsonObject {
                put("quoteResponse", buy.rawJson)
                put("userPublicKey", signerWallet)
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

            // Step D: Simulate EXACT serialized bytes with ORIGINAL blockhash (`replaceRecentBlockhash = false`)!
            val sim = simulateExactTransactionStrict(unsignedTxBase64)

            // For wallet-bound signing: REQUIRE explicit `err == null`! NEVER accept unavailable or AccountNotFound!
            if (!isPreviewOnly) {
                if (sim.status == "unavailable") {
                    error("503 PREFLIGHT_UNAVAILABLE: Solana RPC simulateTransaction unavailable (${sim.errorText}); refusing unverified signing.")
                }
                if (!sim.verifiedErrNull) {
                    error("403 PREFLIGHT_REVERTED: Exact-byte simulation (original blockhash) failed for connected wallet: ${sim.errorText}.")
                }
            }

            val txMessageHash = sha256Base64Payload(unsignedTxBase64)
            val finalStatus = when {
                isPreviewOnly -> "UNVERIFIED_PREVIEW"
                sim.verifiedErrNull -> "VERIFIED_ERR_NULL"
                else -> sim.status
            }

            // Fail-closed: REQUIRE valid numeric slippageBps directly from Jupiter's quote response
            // (NEVER fall back to requested slippageBps if missing or unparseable!)
            val quoteSlippageBps = buy.rawJson["slippageBps"]?.jsonPrimitive?.intOrNull
                ?: error("503 QUOTE_MALFORMED: Jupiter quote response missing valid slippageBps; refusing signing.")
            if (quoteSlippageBps !in 0..10_000 || quoteSlippageBps != slippageBps) {
                error("409 ROUTE_MISMATCH: Jupiter quote slippageBps ($quoteSlippageBps) differs from requested ($slippageBps).")
            }

            // Compute Slippage-Protected Floor strictly from quote outAmount & verified quoteSlippageBps
            val outBig = buy.outAmount.toBigIntegerOrNull()
                ?: error("503 QUOTE_MALFORMED: Jupiter quote outAmount is unparseable.")
            val keepBps = (10_000L - quoteSlippageBps.toLong()).coerceAtLeast(0L)
            val slippageProtectedFloorRaw = outBig.multiply(keepBps.toBigInteger())
                .divide(10_000L.toBigInteger())
                .toString()

            SwapGuardEnvelopeModel(
                quoteId = UUID.randomUUID().toString(),
                mint = mint,
                connectedWallet = signerWallet,
                inputAmountLamports = inputLamports,
                expectedOutAmountRaw = buy.outAmount,
                minOutputAmountRaw = slippageProtectedFloorRaw,
                slippageBps = quoteSlippageBps,
                routeFingerprint = routeFingerprint,
                routeHops = routeHops,
                quoteExpiresAtMs = quoteExpiresAtMs,
                exitVerdict = verdict,
                txMessageHash = txMessageHash,
                unsignedTxBase64 = unsignedTxBase64,
                simulationScope = "executable_jupiter_swap",
                isFullSwapSimulation = true,
                preflightStatus = finalStatus,
                preflightVerified = !isPreviewOnly && sim.verifiedErrNull,
                preflightError = sim.errorText,
                isPreviewOnly = isPreviewOnly,
                roundTripLossPct = rtLossPct,
                routeLabels = buy.venues,
                reasons = reasons
            )
        }
    }

    data class StrictSimOutcome(
        val status: String,
        val verifiedErrNull: Boolean,
        val errorText: String?
    )

    /**
     * Parses a Solana RPC `simulateTransaction` JSON body strictly:
     * REQUIRES `value.containsKey("err") && value["err"] is JsonNull`!
     * A missing `"err"` key is NEVER treated as verified (`err: null`).
     */
    fun parseStrictSimulationResponse(responseBody: String): StrictSimOutcome = runCatching {
        val root = json.parseToJsonElement(responseBody).jsonObject
        root["error"]?.let { rpcErr ->
            return@runCatching StrictSimOutcome("unavailable", false, rpcErr.toString())
        }
        val value = root["result"]?.jsonObject?.get("value")?.jsonObject
            ?: return@runCatching StrictSimOutcome("unavailable", false, "Missing simulation result.value")
        if (!value.containsKey("err")) {
            return@runCatching StrictSimOutcome("reverted", false, "MISSING_SIMULATION_ERR_FIELD")
        }
        val errEl: JsonElement? = value["err"]
        if (errEl is JsonNull) {
            StrictSimOutcome("ok", true, null)
        } else {
            StrictSimOutcome("reverted", false, errEl?.toString() ?: "MISSING_SIMULATION_ERR_FIELD")
        }
    }.getOrElse {
        StrictSimOutcome("unavailable", false, it.message ?: "Malformed RPC JSON")
    }

    /**
     * Simulates exact transaction bytes using the transaction's ORIGINAL recentBlockhash
     * (`replaceRecentBlockhash: false`). Requires literal JSON `err: null` for `verifiedErrNull = true`.
     * NEVER maps missing `err`, AccountNotFound, InsufficientFunds, or RPC unavailability to `ok`.
     */
    private fun simulateExactTransactionStrict(txBase64: String): StrictSimOutcome = runCatching {
        val payload = buildJsonObject {
            put("jsonrpc", "2.0")
            put("id", 1)
            put("method", "simulateTransaction")
            put("params", buildJsonArray {
                add(JsonPrimitive(txBase64))
                add(buildJsonObject {
                    put("encoding", "base64")
                    put("sigVerify", false)
                    put("replaceRecentBlockhash", false)
                    put("commitment", "confirmed")
                })
            })
        }.toString()
        val req = Request.Builder()
            .url(BuildConfig.SOLANA_RPC_URL)
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        directClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) {
                return@runCatching StrictSimOutcome("unavailable", false, "RPC HTTP ${res.code}")
            }
            val body = res.body?.string()
                ?: return@runCatching StrictSimOutcome("unavailable", false, "Empty RPC body")
            parseStrictSimulationResponse(body)
        }
    }.getOrElse {
        StrictSimOutcome("unavailable", false, it.message ?: "Network error")
    }
}
