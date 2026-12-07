package app.sonde.seeker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Biotech
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.Radar
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.sonde.seeker.data.ConnectedWalletState
import app.sonde.seeker.data.FEATURED_MAINNET_PROBES
import app.sonde.seeker.data.FeaturedProbe
import app.sonde.seeker.data.RadarPoolItem
import app.sonde.seeker.data.SondeRepository
import app.sonde.seeker.data.TokenMriReportModel
import app.sonde.seeker.data.WalletMriReportModel
import app.sonde.seeker.sentinel.SentinelExitDepthWorker
import app.sonde.seeker.sentinel.SentinelWatchlistStore
import app.sonde.seeker.wallet.MwaWalletController
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender
import kotlinx.coroutines.launch

@Composable
fun SondeApp(
    initialMint: String?,
    activityResultSender: ActivityResultSender,
    mwaController: MwaWalletController
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    // 0 = Radar, 1 = Wallet Exit MRI, 2 = Token MRI, 3 = Sentinel
    var activeTab by remember { mutableIntStateOf(if (initialMint != null) 2 else 0) }
    var wallet by remember { mutableStateOf<ConnectedWalletState?>(null) }
    var walletError by remember { mutableStateOf<String?>(null) }

    var radarPools by remember { mutableStateOf<List<RadarPoolItem>>(emptyList()) }
    var radarSource by remember { mutableStateOf("Loading live Solana pools…") }
    var radarLoading by remember { mutableStateOf(true) }

    var walletReport by remember { mutableStateOf<WalletMriReportModel?>(null) }
    var walletLoading by remember { mutableStateOf(false) }
    var walletScanError by remember { mutableStateOf<String?>(null) }

    var mriReport by remember { mutableStateOf<TokenMriReportModel?>(null) }
    var mriLoading by remember { mutableStateOf(false) }
    var mriError by remember { mutableStateOf<String?>(null) }

    var swapSheetReport by remember { mutableStateOf<TokenMriReportModel?>(null) }
    var watchlist by remember { mutableStateOf(SentinelWatchlistStore.load(context)) }
    var sentinelNote by remember { mutableStateOf<String?>(null) }

    fun scanMint(mint: String) {
        activeTab = 2
        mriLoading = true
        mriError = null
        scope.launch {
            runCatching { SondeRepository.fetchTokenMri(mint) }
                .onSuccess { mriReport = it }
                .onFailure { mriError = it.message ?: "Failed to scan token MRI" }
            mriLoading = false
        }
    }

    fun scanWallet(address: String) {
        activeTab = 1
        walletLoading = true
        walletScanError = null
        scope.launch {
            runCatching { SondeRepository.fetchWalletExitMri(address) }
                .onSuccess { walletReport = it }
                .onFailure { walletScanError = it.message ?: "Failed to scan wallet exit MRI" }
            walletLoading = false
        }
    }

    LaunchedEffect(Unit) {
        radarLoading = true
        val (pools, source) = SondeRepository.fetchRadarPools()
        radarPools = pools
        radarSource = source
        radarLoading = false
    }

    LaunchedEffect(initialMint) {
        if (!initialMint.isNullOrBlank()) {
            scanMint(initialMint)
        }
    }

    SondeTheme {
        Scaffold(
            containerColor = SondeColors.OledBlack,
            topBar = {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.OledBlack)
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            "SONDE",
                            color = SondeColors.TextPrimary,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Black,
                            letterSpacing = 1.5.sp
                        )
                        Text(
                            "NATIVE KOTLIN · SEEKER MWA 2.0",
                            color = SondeColors.Emerald,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Row(
                        modifier = Modifier
                            .background(SondeColors.Surface, RoundedCornerShape(999.dp))
                            .border(1.dp, SondeColors.Border, RoundedCornerShape(999.dp))
                            .clickable {
                                scope.launch {
                                    walletError = null
                                    mwaController.connect(activityResultSender)
                                        .onSuccess { wallet = it }
                                        .onFailure { walletError = it.message }
                                }
                            }
                            .padding(horizontal = 12.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.AccountBalanceWallet,
                            contentDescription = "Wallet",
                            tint = SondeColors.Emerald,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = wallet?.let { "${it.walletLabel} · ${shortAddress(it.publicKeyBase58, 4, 4)}" }
                                ?: "Connect MWA",
                            color = SondeColors.TextPrimary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            },
            bottomBar = {
                NavigationBar(containerColor = SondeColors.Surface) {
                    NavigationBarItem(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        icon = { Icon(Icons.Default.Radar, contentDescription = "Radar") },
                        label = { Text("Radar", fontSize = 11.sp) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = SondeColors.Emerald,
                            selectedTextColor = SondeColors.Emerald,
                            indicatorColor = SondeColors.SurfaceElevated
                        )
                    )
                    NavigationBarItem(
                        selected = activeTab == 1,
                        onClick = {
                            activeTab = 1
                            if (walletReport == null && !walletLoading) {
                                scanWallet(wallet?.publicKeyBase58 ?: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY")
                            }
                        },
                        icon = { Icon(Icons.Default.AccountBalanceWallet, contentDescription = "Wallet") },
                        label = { Text("Wallet", fontSize = 11.sp) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = SondeColors.Emerald,
                            selectedTextColor = SondeColors.Emerald,
                            indicatorColor = SondeColors.SurfaceElevated
                        )
                    )
                    NavigationBarItem(
                        selected = activeTab == 2,
                        onClick = {
                            activeTab = 2
                            if (mriReport == null && !mriLoading) {
                                scanMint(FEATURED_MAINNET_PROBES.first().mint)
                            }
                        },
                        icon = { Icon(Icons.Default.Biotech, contentDescription = "MRI") },
                        label = { Text("MRI", fontSize = 11.sp) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = SondeColors.Emerald,
                            selectedTextColor = SondeColors.Emerald,
                            indicatorColor = SondeColors.SurfaceElevated
                        )
                    )
                    NavigationBarItem(
                        selected = activeTab == 3,
                        onClick = {
                            activeTab = 3
                            watchlist = SentinelWatchlistStore.load(context)
                        },
                        icon = { Icon(Icons.Default.NotificationsActive, contentDescription = "Sentinel") },
                        label = { Text("Sentinel", fontSize = 11.sp) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = SondeColors.Emerald,
                            selectedTextColor = SondeColors.Emerald,
                            indicatorColor = SondeColors.SurfaceElevated
                        )
                    )
                }
            }
        ) { innerPadding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                walletError?.let { err ->
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 4.dp)
                            .background(SondeColors.Crimson.copy(alpha = 0.14f), RoundedCornerShape(10.dp))
                            .padding(10.dp)
                    ) {
                        Text(err, color = SondeColors.Crimson, fontSize = 11.sp)
                    }
                }

                when (activeTab) {
                    0 -> RadarScreen(
                        pools = radarPools,
                        sourceLabel = radarSource,
                        loading = radarLoading,
                        onSelectProbe = { probe ->
                            if (probe.isWallet) scanWallet(probe.mint) else scanMint(probe.mint)
                        },
                        onSelectMint = { scanMint(it) }
                    )

                    1 -> WalletMriScreen(
                        connectedWallet = wallet,
                        report = walletReport,
                        loading = walletLoading,
                        error = walletScanError,
                        onScanWallet = { scanWallet(it) },
                        onOpenTokenMri = { scanMint(it) }
                    )

                    2 -> MriScreen(
                        report = mriReport,
                        loading = mriLoading,
                        error = mriError,
                        onScanMint = { scanMint(it) },
                        onWatchMint = { rep ->
                            watchlist = SentinelWatchlistStore.addOrUpdate(context, rep.mint, rep.symbol, 8.0, 1.0)
                            sentinelNote = "Added ${rep.symbol} (1.0 SOL size) to WorkManager background Sentinel."
                            activeTab = 3
                        },
                        onOpenSafeSwap = { rep -> swapSheetReport = rep }
                    )

                    else -> SentinelScreen(
                        watchlist = watchlist,
                        statusNote = sentinelNote,
                        onRunBackgroundScan = {
                            SentinelExitDepthWorker.enqueueImmediateScan(context)
                            sentinelNote = "Enqueued SentinelExitDepthWorker in Android WorkManager (user position sizes)."
                        },
                        onTestNotification = {
                            val target = watchlist.firstOrNull()
                            val mint = target?.mint ?: FEATURED_MAINNET_PROBES.first().mint
                            val sym = target?.symbol ?: "JUP"
                            SentinelExitDepthWorker.dispatchAlertNotification(
                                context = context,
                                mint = mint,
                                symbol = sym,
                                message = "Test Sentinel alert: tap to deep-link into $sym Token MRI."
                            )
                            sentinelNote = "Dispatched Android notification with deep-link PendingIntent for $sym."
                        },
                        onOpenMint = { scanMint(it) },
                        onUpdatePositionSize = { item, newSize ->
                            watchlist = SentinelWatchlistStore.addOrUpdate(
                                context = context,
                                mint = item.mint,
                                symbol = item.symbol,
                                maxLossPct = item.maxLossPct,
                                positionSizeSol = newSize
                            )
                            sentinelNote = "Updated ${item.symbol} Sentinel scan size to $newSize SOL."
                        },
                        onRemoveMint = { mint ->
                            watchlist = SentinelWatchlistStore.remove(context, mint)
                        }
                    )
                }
            }
        }

        swapSheetReport?.let { rep ->
            SwapGuardSheet(
                report = rep,
                wallet = wallet,
                mwaController = mwaController,
                activityResultSender = activityResultSender,
                onWalletConnected = { wallet = it },
                onDismiss = { swapSheetReport = null }
            )
        }
    }
}

@Composable
private fun RadarScreen(
    pools: List<RadarPoolItem>,
    sourceLabel: String,
    loading: Boolean,
    onSelectProbe: (FeaturedProbe) -> Unit,
    onSelectMint: (String) -> Unit
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(18.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    "FEATURED MAINNET PROBES",
                    color = SondeColors.TextMuted,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFamily = FontFamily.Monospace
                )
                FEATURED_MAINNET_PROBES.forEach { probe ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(SondeColors.SurfaceElevated, RoundedCornerShape(12.dp))
                            .clickable { onSelectProbe(probe) }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(probe.label, color = SondeColors.TextPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            Text(probe.subtitle, color = SondeColors.TextMuted, fontSize = 11.sp)
                        }
                        Text(
                            if (probe.isWallet) "WALLET →" else "MRI →",
                            color = SondeColors.Emerald,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }

        item {
            Spacer(Modifier.height(2.dp))
            Text(
                "LIVE SOLANA TRENDING POOLS · $sourceLabel",
                color = SondeColors.TextMuted,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace
            )
        }

        if (loading) {
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 24.dp),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator(color = SondeColors.Emerald, modifier = Modifier.size(28.dp))
                }
            }
        } else {
            items(pools, key = { it.mint }) { pool ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.Surface, RoundedCornerShape(14.dp))
                        .border(1.dp, SondeColors.Border, RoundedCornerShape(14.dp))
                        .clickable { onSelectMint(pool.mint) }
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(pool.symbol, color = SondeColors.TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text("${pool.dex} · Liq ${formatUsdCompact(pool.liquidityUsd)}", color = SondeColors.TextMuted, fontSize = 11.sp)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(formatUsdCompact(pool.priceUsd), color = SondeColors.TextPrimary, fontSize = 13.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold)
                        pool.priceChange24hPct?.let { chg ->
                            Text(
                                "${if (chg >= 0) "+" else ""}${"%.1f".format(chg)}%",
                                color = if (chg >= 0) SondeColors.Emerald else SondeColors.Crimson,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                }
            }
        }

        item {
            AttributionFooter()
        }
    }
}
