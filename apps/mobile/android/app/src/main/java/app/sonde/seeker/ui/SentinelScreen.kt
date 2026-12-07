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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.sonde.seeker.data.WatchedMint

@Composable
fun SentinelScreen(
    watchlist: List<WatchedMint>,
    statusNote: String?,
    onRunBackgroundScan: () -> Unit,
    onTestNotification: () -> Unit,
    onOpenMint: (String) -> Unit,
    onUpdatePositionSize: (WatchedMint, Double) -> Unit,
    onRemoveMint: (String) -> Unit
) {
    val sizeSteps = listOf(0.5, 1.0, 2.0, 5.0, 10.0)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(SondeColors.Surface, RoundedCornerShape(18.dp))
                .border(1.dp, SondeColors.Border, RoundedCornerShape(18.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.NotificationsActive, contentDescription = null, tint = SondeColors.Emerald, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    "ANDROID WORKMANAGER BACKGROUND SENTINEL",
                    color = SondeColors.Emerald,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            }
            Text(
                "Scans each watched token at YOUR configured position size every 15 minutes in the background, merges updates atomically, retries on upstream outages (Result.retry()), and fires deep-link Android notifications.",
                color = SondeColors.TextMuted,
                fontSize = 12.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = onRunBackgroundScan,
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = SondeColors.Emerald, contentColor = Color.Black),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Scan Now", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
                OutlinedButton(
                    onClick = onTestNotification,
                    shape = RoundedCornerShape(12.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, SondeColors.Border)
                ) {
                    Text("Test Alert", color = SondeColors.TextPrimary, fontSize = 12.sp)
                }
            }
            if (statusNote != null) {
                Text(statusNote, color = SondeColors.Emerald, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
            }
        }

        Text(
            "WATCHED MINTS (${watchlist.size})",
            color = SondeColors.TextMuted,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = FontFamily.Monospace
        )

        if (watchlist.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(16.dp))
                    .padding(20.dp),
                contentAlignment = Alignment.Center
            ) {
                Text("No watched tokens yet. Tap Watch on any Token MRI screen.", color = SondeColors.TextMuted, fontSize = 12.sp)
            }
        } else {
            watchlist.forEach { item ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.Surface, RoundedCornerShape(16.dp))
                        .border(
                            1.dp,
                            if (item.alertTriggered) SondeColors.Crimson else SondeColors.Border,
                            RoundedCornerShape(16.dp)
                        )
                        .clickable { onOpenMint(item.mint) }
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                "${item.symbol} · ${item.positionSizeSol} SOL · Max Loss ${item.maxLossPct}%",
                                color = SondeColors.TextPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                shortAddress(item.mint, 8, 8),
                                color = SondeColors.TextMuted,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                        IconButton(onClick = { onRemoveMint(item.mint) }) {
                            Icon(Icons.Default.Delete, contentDescription = "Remove", tint = SondeColors.TextMuted, modifier = Modifier.size(18.dp))
                        }
                    }

                    // Per-token position size selector (used directly by SentinelExitDepthWorker!)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Size:", color = SondeColors.TextMuted, fontSize = 10.sp)
                        sizeSteps.forEach { sz ->
                            val selected = item.positionSizeSol == sz
                            Text(
                                "${sz}S",
                                color = if (selected) Color.Black else SondeColors.TextMuted,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                modifier = Modifier
                                    .background(
                                        if (selected) SondeColors.Emerald else SondeColors.SurfaceElevated,
                                        RoundedCornerShape(6.dp)
                                    )
                                    .clickable { onUpdatePositionSize(item, sz) }
                                    .padding(horizontal = 7.dp, vertical = 3.dp)
                            )
                        }
                    }

                    if (item.alertMessage.isNotBlank()) {
                        val isUnavailableOrRetry =
                            item.alertMessage.contains("EVIDENCE_UNAVAILABLE", ignoreCase = true) ||
                                item.alertMessage.contains("upstream", ignoreCase = true) ||
                                item.alertMessage.contains("retry", ignoreCase = true)
                        // Check EVIDENCE_UNAVAILABLE / upstream BEFORE breach status so missing evidence ALWAYS renders amber!
                        val msgColor = when {
                            isUnavailableOrRetry -> SondeColors.Amber
                            item.alertTriggered -> SondeColors.Crimson
                            else -> SondeColors.Emerald
                        }
                        Text(
                            text = item.alertMessage,
                            color = msgColor,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(4.dp))
        AttributionFooter()
    }
}
