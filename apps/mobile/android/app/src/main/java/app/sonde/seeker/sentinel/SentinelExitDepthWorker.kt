package app.sonde.seeker.sentinel

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.sonde.seeker.MainActivity
import app.sonde.seeker.R
import app.sonde.seeker.data.SondeRepository
import app.sonde.seeker.data.WatchedMint
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID
import java.util.concurrent.TimeUnit

object SentinelWatchlistStore {
    private const val PREFS_NAME = "sonde_sentinel_prefs"
    private const val KEY_WATCHLIST = "watched_mints_json"
    private val json = Json { ignoreUnknownKeys = true }
    private val storeLock = Any()

    private val defaultWatchlist = listOf(
        WatchedMint(
            mint = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
            symbol = "JUP",
            positionSizeSol = 2.0,
            maxLossPct = 5.0
        ),
        WatchedMint(
            mint = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
            symbol = "PYUSD",
            positionSizeSol = 5.0,
            maxLossPct = 5.0
        )
    )

    fun load(context: Context): List<WatchedMint> = synchronized(storeLock) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_WATCHLIST, null) ?: return@synchronized defaultWatchlist
        runCatching { json.decodeFromString<List<WatchedMint>>(raw) }.getOrElse { defaultWatchlist }
    }

    private fun saveLocked(context: Context, list: List<WatchedMint>) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_WATCHLIST, json.encodeToString(list)).commit()
    }

    fun addOrUpdate(
        context: Context,
        mint: String,
        symbol: String,
        maxLossPct: Double,
        positionSizeSol: Double = 1.0
    ): List<WatchedMint> = synchronized(storeLock) {
        val current = load(context).toMutableList()
        val idx = current.indexOfFirst { it.mint == mint }
        val existing = if (idx >= 0) current[idx] else null
        val entry = WatchedMint(
            mint = mint,
            symbol = symbol,
            positionSizeSol = positionSizeSol.coerceAtLeast(0.05),
            maxLossPct = maxLossPct,
            watchRevision = UUID.randomUUID().toString(),
            lastLossPct = existing?.lastLossPct,
            lastCheckedAtMs = existing?.lastCheckedAtMs ?: 0L,
            alertTriggered = existing?.alertTriggered ?: false,
            alertMessage = existing?.alertMessage.orEmpty()
        )
        if (idx >= 0) current[idx] = entry else current.add(0, entry)
        saveLocked(context, current)
        current
    }

    fun remove(context: Context, mint: String): List<WatchedMint> = synchronized(storeLock) {
        val updated = load(context).filterNot { it.mint == mint }
        saveLocked(context, updated)
        updated
    }

    /**
     * Atomically verifies under lock that the watched mint STILL exists with the EXACT
     * `watchRevision` (unique per add/edit!), `positionSizeSol`, and `maxLossPct` that were
     * scanned. Removing and re-adding a mint with identical settings generates a new
     * `watchRevision`, guaranteeing stale in-flight scan results are discarded!
     */
    fun mergeIfUnchanged(
        context: Context,
        expectedMint: String,
        expectedRevision: String,
        expectedPositionSizeSol: Double,
        expectedMaxLossPct: Double,
        transform: (WatchedMint) -> WatchedMint
    ): Boolean = mergeIfUnchangedAndNotify(
        context = context,
        expectedMint = expectedMint,
        expectedRevision = expectedRevision,
        expectedPositionSizeSol = expectedPositionSizeSol,
        expectedMaxLossPct = expectedMaxLossPct,
        transform = transform,
        onCommitted = {}
    )

    fun mergeIfUnchangedAndNotify(
        context: Context,
        expectedMint: String,
        expectedRevision: String,
        expectedPositionSizeSol: Double,
        expectedMaxLossPct: Double,
        transform: (WatchedMint) -> WatchedMint,
        onCommitted: () -> Unit
    ): Boolean = synchronized(storeLock) {
        val current = load(context)
        val liveItem = current.firstOrNull { it.mint == expectedMint } ?: return@synchronized false
        if (
            liveItem.watchRevision != expectedRevision ||
            liveItem.positionSizeSol != expectedPositionSizeSol ||
            liveItem.maxLossPct != expectedMaxLossPct
        ) {
            return@synchronized false
        }
        val updated = current.map { item ->
            if (item.mint == expectedMint) transform(item) else item
        }
        saveLocked(context, updated)
        onCommitted()
        true
    }
}

class SentinelExitDepthWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        ensureNotificationChannel(applicationContext)
        val snapshot = SentinelWatchlistStore.load(applicationContext)
        if (snapshot.isEmpty()) return Result.success()

        var upstreamFailureCount = 0

        for (item in snapshot) {
            // Probe at the user's configured position size (never hardcoded 1 SOL!)
            val probeSizeSol = item.positionSizeSol.coerceAtLeast(0.05)
            val probe = SondeRepository.probeJupiterRoundTrip(item.mint, probeSizeSol, 150)
            val now = System.currentTimeMillis()

            if (probe.errorKind == "upstream_error") {
                upstreamFailureCount++
                // Preserve last verified loss & alert state during upstream outages; discard if revision changed
                SentinelWatchlistStore.mergeIfUnchanged(
                    context = applicationContext,
                    expectedMint = item.mint,
                    expectedRevision = item.watchRevision,
                    expectedPositionSizeSol = item.positionSizeSol,
                    expectedMaxLossPct = item.maxLossPct
                ) { latest ->
                    latest.copy(
                        lastCheckedAtMs = now,
                        alertMessage = if (latest.alertMessage.isNotBlank()) {
                            "${latest.alertMessage} (upstream retry scheduled)"
                        } else {
                            "Upstream quote unavailable; preserving last verified state & retrying."
                        }
                    )
                }
                continue
            }

            // NEVER classify missing exit-loss / buy-leg no_route as "healthy"!
            if (!probe.sellBlocked && probe.roundTripLossPct == null) {
                SentinelWatchlistStore.mergeIfUnchanged(
                    context = applicationContext,
                    expectedMint = item.mint,
                    expectedRevision = item.watchRevision,
                    expectedPositionSizeSol = item.positionSizeSol,
                    expectedMaxLossPct = item.maxLossPct
                ) { latest ->
                    latest.copy(
                        lastCheckedAtMs = now,
                        alertMessage = "EVIDENCE_UNAVAILABLE (${probeSizeSol} SOL): No executable buy route to measure exit depth."
                    )
                }
                continue
            }

            val breached = probe.sellBlocked ||
                (probe.roundTripLossPct != null && probe.roundTripLossPct > item.maxLossPct)

            val alertMsg = when {
                probe.sellBlocked -> "CRITICAL (${probeSizeSol} SOL): Sell route disappeared (no_route trap) on Jupiter."
                probe.roundTripLossPct != null && probe.roundTripLossPct > item.maxLossPct ->
                    "EXIT CLIFF (${probeSizeSol} SOL): Round-trip loss reached ${"%.2f".format(probe.roundTripLossPct)}% (> ${item.maxLossPct}%)."
                else -> "Exit depth verified healthy at ${probeSizeSol} SOL (${"%.2f%%".format(probe.roundTripLossPct!!)})."
            }

            // Re-read, validate watchRevision, save, AND dispatch notification atomically under storeLock!
            SentinelWatchlistStore.mergeIfUnchangedAndNotify(
                context = applicationContext,
                expectedMint = item.mint,
                expectedRevision = item.watchRevision,
                expectedPositionSizeSol = item.positionSizeSol,
                expectedMaxLossPct = item.maxLossPct,
                transform = { latest ->
                    latest.copy(
                        lastLossPct = probe.roundTripLossPct,
                        lastCheckedAtMs = now,
                        alertTriggered = breached,
                        alertMessage = alertMsg
                    )
                },
                onCommitted = {
                    if (breached) {
                        dispatchAlertNotification(
                            context = applicationContext,
                            mint = item.mint,
                            symbol = item.symbol,
                            message = alertMsg
                        )
                    }
                }
            )
        }

        return if (upstreamFailureCount > 0) Result.retry() else Result.success()
    }

    companion object {
        const val CHANNEL_ID = "sonde_sentinel_alerts"
        const val UNIQUE_WORK_NAME = "sonde_sentinel_exit_depth_periodic"
        const val EXTRA_MINT = "extra_sentinel_mint"

        fun ensureNotificationChannel(context: Context) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (manager.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "SONDE Exit-Depth Sentinel",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Background Solana liquidity cliff & Token-2022 trap alerts."
            }
            manager.createNotificationChannel(channel)
        }

        fun schedulePeriodic(context: Context) {
            ensureNotificationChannel(context)
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<SentinelExitDepthWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }

        fun enqueueImmediateScan(context: Context) {
            ensureNotificationChannel(context)
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<SentinelExitDepthWorker>()
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueue(request)
        }

        fun dispatchAlertNotification(
            context: Context,
            mint: String,
            symbol: String,
            message: String
        ) {
            ensureNotificationChannel(context)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) return
            }

            val deepLinkIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_MINT, mint)
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                mint.hashCode(),
                deepLinkIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle("SONDE Sentinel · $symbol")
                .setContentText(message)
                .setStyle(NotificationCompat.BigTextStyle().bigText(message))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .build()

            NotificationManagerCompat.from(context).notify(mint.hashCode(), notification)
        }
    }
}
