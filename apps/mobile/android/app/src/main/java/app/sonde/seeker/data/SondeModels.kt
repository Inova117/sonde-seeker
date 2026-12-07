package app.sonde.seeker.data

import kotlinx.serialization.Serializable

data class FeaturedProbe(
    val label: String,
    val subtitle: String,
    val mint: String,
    val isWallet: Boolean = false
)

val FEATURED_MAINNET_PROBES = listOf(
    FeaturedProbe(
        label = "JUP",
        subtitle = "Clean SPL · Deep Exit",
        mint = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"
    ),
    FeaturedProbe(
        label = "USDC",
        subtitle = "Issuer Controls · Classic SPL",
        mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
    ),
    FeaturedProbe(
        label = "PYUSD",
        subtitle = "Token-2022 · PermanentDelegate",
        mint = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo"
    ),
    FeaturedProbe(
        label = "BERN",
        subtitle = "Token-2022 · 5% TransferFee",
        mint = "CKfatsPMUf8SkiURsDXs7eK6GWb4Jsd6UDbs7twMCWxo"
    ),
    FeaturedProbe(
        label = "Toly.sol",
        subtitle = "Wallet Real-Exit Haircut MRI",
        mint = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
        isWallet = true
    )
)

data class Token2022TlvInfo(
    val ownerProgramId: String,
    val tokenStandard: String,
    val decimals: Int,
    val mintAuthority: String?,
    val freezeAuthority: String?,
    val permanentDelegate: String?,
    val transferHookProgramId: String?,
    val transferFeeBps: Int,
    val transferFeeStatus: String = "NONE",
    val activeTransferFeeEpoch: Long?,
    val newerTransferFeeEpoch: Long?,
    val clusterEpochUsed: Long?,
    val isNonTransferable: Boolean,
    val defaultAccountStateFrozen: Boolean,
    val tlvVerified: Boolean,
    val tlvTruncated: Boolean,
    val extensionNames: List<String>,
    val warnings: List<String>
)

data class RoundTripTier(
    val solSize: Double,
    val buyPriceImpactPct: Double?,
    val roundTripLossPct: Double?,
    val solReturned: Double?,
    val sellBlocked: Boolean,
    val errorKind: String,
    val routeLabels: List<String>
)

data class PreflightInfo(
    val status: String,
    val simulationScope: String,
    val isFullSwapSimulation: Boolean,
    val computeUnitsConsumed: Long?,
    val errorMessage: String?
)

data class TokenMriReportModel(
    val mint: String,
    val symbol: String,
    val name: String,
    val priceUsd: Double?,
    val liquidityUsd: Double?,
    val volume24hUsd: Double?,
    val survivalScore: Int,
    val tier: String,
    val dataSource: String,
    val forensics: Token2022TlvInfo,
    val roundTripTiers: List<RoundTripTier>,
    val roundTripVerdict: String,
    val referenceLoss1SolPct: Double?,
    val isUnsellableTrap: Boolean,
    val preflight: PreflightInfo,
    val reasons: List<String>,
    val timestampMs: Long
)

data class SwapGuardEnvelopeModel(
    val quoteId: String,
    val mint: String,
    val connectedWallet: String,
    val inputAmountLamports: Long,
    val expectedOutAmountRaw: String,
    val minOutputAmountRaw: String,
    val slippageBps: Int,
    val routeFingerprint: String,
    val routeHops: List<String>,
    val quoteExpiresAtMs: Long,
    val exitVerdict: String,
    val txMessageHash: String,
    val unsignedTxBase64: String,
    val simulationScope: String,
    val isFullSwapSimulation: Boolean,
    val preflightStatus: String,
    val preflightVerified: Boolean,
    val preflightError: String?,
    val isPreviewOnly: Boolean,
    val roundTripLossPct: Double?,
    val routeLabels: List<String>,
    val reasons: List<String>
)

data class RadarPoolItem(
    val mint: String,
    val symbol: String,
    val name: String,
    val dex: String,
    val priceUsd: Double?,
    val liquidityUsd: Double?,
    val volume24hUsd: Double?,
    val priceChange24hPct: Double?
)

data class WalletPositionItem(
    val mint: String,
    val symbol: String,
    val tokenStandard: String,
    val uiAmount: Double,
    val paperValueUsd: Double?,
    val realExitValueUsd: Double?,
    val realExitSolReturned: Double? = null,
    val haircutPct: Double?,
    val status: String
)

data class WalletMriReportModel(
    val walletAddress: String,
    val solanaSlot: Long?,
    val nativeSolBalance: Double,
    val nativeSolValueUsd: Double?,
    val totalPaperValueUsd: Double?,
    val totalRealExitValueUsd: Double?,
    val usdPricingUnavailable: Boolean = false,
    val portfolioHaircutPct: Double,
    val hiddenExitHaircutUsd: Double,
    val healthScore: Int,
    val toxicCount: Int,
    val illiquidCount: Int,
    val totalTokenAccounts: Int = 0,
    val scannedTokenAccounts: Int = 0,
    val unpricedCount: Int = 0,
    val unquotedExitCount: Int = 0,
    val dataSource: String,
    val positions: List<WalletPositionItem>
)

@Serializable
data class WatchedMint(
    val mint: String,
    val symbol: String,
    val positionSizeSol: Double = 1.0,
    val maxLossPct: Double = 8.0,
    val watchRevision: String = "v1",
    val lastLossPct: Double? = null,
    val lastCheckedAtMs: Long = 0L,
    val alertTriggered: Boolean = false,
    val alertMessage: String = ""
)

data class ConnectedWalletState(
    val publicKeyBase58: String,
    val walletLabel: String,
    val walletUriBase: String?,
    val authToken: String?
)
