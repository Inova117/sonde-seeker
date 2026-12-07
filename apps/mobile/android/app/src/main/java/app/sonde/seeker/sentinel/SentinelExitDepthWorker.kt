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
import java.util.concurrent.TimeUnit

object SentinelWatchlistStore {
    private const val PREFS_NAME = "sonde_sentinel_prefs"
    private const val KEY_WATCHLIST = "watched_mints_json"
    private val json = Json { ignoreUnknownKeys = true }

    private val defaultWatchlist = listOf(
        WatchedMint(
            mint = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
            symbol = "JUP",
            maxLossPct = 5.0
        ),
        WatchedMint(
            mint = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
            symbol = "PYUSD",
            maxLossPct = 5.0
        )
    )

    fun load(context: Context): List<WatchedMint> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_WATCHLIST, null) ?: return defaultWatchlist
        return runCatching { json.decodeFromString<List<WatchedMint>>(raw) }.getOrElse { defaultWatchlist }
    }

    fun save(context: Context, list: List<WatchedMint>) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_WATCHLIST, json.encodeToString(list)).apply()
    }

    fun addOrUpdate(context: Context, mint: String, symbol: String, maxLossPct: Double): List<WatchedMint> {
        val current = load(context).toMutableList()
        val idx = current.indexOfFirst { it.mint == mint }
        val entry = WatchedMint(mint = mint, symbol = symbol, maxLossPct = maxLossPct)
        if (idx >= 0) current[idx] = entry else current.add(0, entry)
        save(context, current)
        return current
    }

    fun remove(context: Context, mint: String): List<WatchedMint> {
        val updated = load(context).filterNot { it.mint == mint }
        save(context, updated)
        return updated
    }
}

class SentinelExitDepthWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        ensureNotificationChannel(applicationContext)
        val watchlist = SentinelWatchlistStore.load(applicationContext)
        if (watchlist.isEmpty()) return Result.success()

        val updated = mutableListOf<WatchedMint>()
        for (item in watchlist) {
            val probe = SondeRepository.probeJupiterRoundTrip(item.mint, 1.0, 150)
            val now = System.currentTimeMillis()
            val breached = probe.sellBlocked ||
                (probe.roundTripLossPct != null && probe.roundTripLossPct > item.maxLossPct)

            val alertMsg = when {
                probe.sellBlocked -> "CRITICAL: Sell route disappeared (no_route trap) on Jupiter."
                probe.roundTripLossPct != null && probe.roundTripLossPct > item.maxLossPct ->
                    "EXIT CLIFF: 1 SOL round-trip loss reached ${"%.2f".format(probe.roundTripLossPct)}% (> ${item.maxLossPct}%)."
                probe.errorKind == "upstream_error" -> "Upstream quote timeout (will retry)."
                else -> "Exit depth healthy (${probe.roundTripLossPct?.let { "%.2f%%".format(it) } ?: "—"})."
            }

            if (breached) {
                dispatchAlertNotification(
                    context = applicationContext,
                    mint = item.mint,
                    symbol = item.symbol,
                    message = alertMsg
                )
            }

            updated.add(
                item.copy(
                    lastLossPct = probe.roundTripLossPct,
                    lastCheckedAtMs = now,
                    alertTriggered = breached,
                    alertMessage = alertMsg
                )
            )
        }

        SentinelWatchlistStore.save(applicationContext, updated)
        return Result.success()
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
