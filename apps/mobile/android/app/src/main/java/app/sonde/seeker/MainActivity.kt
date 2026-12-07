package app.sonde.seeker

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import app.sonde.seeker.sentinel.SentinelExitDepthWorker
import app.sonde.seeker.ui.SondeApp
import app.sonde.seeker.wallet.MwaWalletController
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender

class MainActivity : ComponentActivity() {
    private lateinit var activityResultSender: ActivityResultSender
    private val mwaController = MwaWalletController()
    private var deepLinkMint by mutableStateOf<String?>(null)

    private val requestNotificationPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* Permission result handled gracefully by NotificationManager check */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Official Solana Mobile MWA 2.0 ActivityResultSender must be registered before onStart()
        activityResultSender = ActivityResultSender(this)

        // Schedule native Android WorkManager background exit-depth Sentinel
        SentinelExitDepthWorker.schedulePeriodic(this)
        requestNotificationsIfNeeded()

        deepLinkMint = extractMintFromIntent(intent)

        setContent {
            SondeApp(
                initialMint = deepLinkMint,
                activityResultSender = activityResultSender,
                mwaController = mwaController
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        extractMintFromIntent(intent)?.let { mint ->
            deepLinkMint = mint
        }
    }

    private fun extractMintFromIntent(intent: Intent?): String? {
        val extra = intent?.getStringExtra(SentinelExitDepthWorker.EXTRA_MINT)
        if (!extra.isNullOrBlank()) return extra
        val data = intent?.data
        if (data?.scheme == "sonde" && data.host == "mri") {
            return data.pathSegments.firstOrNull()?.takeIf { it.isNotBlank() }
        }
        return null
    }

    private fun requestNotificationsIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                requestNotificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
}
