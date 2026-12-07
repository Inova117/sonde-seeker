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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.sonde.seeker.data.ConnectedWalletState
import app.sonde.seeker.data.WalletMriReportModel

private const val TOLY_WALLET = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY"

@Composable
fun WalletMriScreen(
    connectedWallet: ConnectedWalletState?,
    report: WalletMriReportModel?,
    loading: Boolean,
    error: String?,
    onScanWallet: (String) -> Unit,
    onOpenTokenMri: (String) -> Unit
) {
    var walletInput by remember(report?.walletAddress, connectedWallet?.publicKeyBase58) {
        mutableStateOf(report?.walletAddress ?: connectedWallet?.publicKeyBase58 ?: TOLY_WALLET)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            "WALLET REAL-EXIT VALUE MRI",
            color = SondeColors.TextMuted,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = FontFamily.Monospace
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = walletInput,
                onValueChange = { walletInput = it },
                placeholder = { Text("Solana wallet address…", color = SondeColors.TextMuted, fontSize = 12.sp) },
                singleLine = true,
                modifier = Modifier.weight(1f),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = SondeColors.Emerald,
                    unfocusedBorderColor = SondeColors.Border,
                    focusedTextColor = SondeColors.TextPrimary,
                    unfocusedTextColor = SondeColors.TextPrimary,
                    focusedContainerColor = SondeColors.Surface,
                    unfocusedContainerColor = SondeColors.Surface
                ),
                shape = RoundedCornerShape(14.dp)
            )
            Button(
                onClick = { if (walletInput.isNotBlank()) onScanWallet(walletInput.trim()) },
                colors = ButtonDefaults.buttonColors(containerColor = SondeColors.Emerald, contentColor = Color.Black),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.height(52.dp)
            ) {
                Icon(Icons.Default.Search, contentDescription = "Scan Wallet")
            }
        }

        // Quick 1-tap presets: Connected MWA Wallet + Toly.sol
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            connectedWallet?.let { w ->
                Box(
                    modifier = Modifier
                        .background(SondeColors.Surface, RoundedCornerShape(10.dp))
                        .border(1.dp, SondeColors.Emerald.copy(alpha = 0.5f), RoundedCornerShape(10.dp))
                        .clickable {
                            walletInput = w.publicKeyBase58
                            onScanWallet(w.publicKeyBase58)
                        }
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                ) {
                    Text(
                        "My ${w.walletLabel}",
                        color = SondeColors.Emerald,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
            Box(
                modifier = Modifier
                    .background(SondeColors.Surface, RoundedCornerShape(10.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(10.dp))
                    .clickable {
                        walletInput = TOLY_WALLET
                        onScanWallet(TOLY_WALLET)
                    }
                    .padding(horizontal = 10.dp, vertical = 6.dp)
            ) {
                Text(
                    "Probe Toly.sol",
                    color = SondeColors.TextPrimary,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }

        if (loading) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(18.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(18.dp))
                    .padding(28.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = SondeColors.Emerald, modifier = Modifier.size(28.dp))
                    Spacer(Modifier.height(10.dp))
                    Text(
                        "Simulating full-balance Jupiter exits across SPL & Token-2022…",
                        color = SondeColors.TextMuted,
                        fontSize = 12.sp
                    )
                }
            }
        }

        error?.let { err ->
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Crimson.copy(alpha = 0.14f), RoundedCornerShape(12.dp))
                    .padding(12.dp)
            ) {
                Text(err, color = SondeColors.Crimson, fontSize = 12.sp)
            }
        }

        if (report != null && !loading) {
            // Portfolio Paper vs Real Exit Card
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(20.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(20.dp))
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            shortAddress(report.walletAddress, 6, 6),
                            color = SondeColors.TextPrimary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            "Slot #${report.solanaSlot ?: "Live"} · ${"%.3f".format(report.nativeSolBalance)} SOL",
                            color = SondeColors.TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            "${report.healthScore}",
                            color = if (report.healthScore >= 80) SondeColors.Emerald else if (report.healthScore >= 55) SondeColors.Amber else SondeColors.Crimson,
                            fontSize = 28.sp,
                            fontWeight = FontWeight.ExtraBold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text("HEALTH", color = SondeColors.TextMuted, fontSize = 9.sp, fontFamily = FontFamily.Monospace)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    WalletStatBox(
                        "Paper Value",
                        if (report.usdPricingUnavailable) "USD unavailable" else formatUsdCompact(report.totalPaperValueUsd),
                        if (report.usdPricingUnavailable) SondeColors.Amber else SondeColors.TextPrimary
                    )
                    WalletStatBox(
                        "Real Liquid Exit",
                        if (report.usdPricingUnavailable) "${"%.3f".format(report.nativeSolBalance)} SOL+" else formatUsdCompact(report.totalRealExitValueUsd),
                        SondeColors.Emerald
                    )
                    WalletStatBox(
                        "Hidden Haircut",
                        if (report.usdPricingUnavailable) "USD unavail" else "-${"%.2f".format(report.portfolioHaircutPct)}%",
                        if (report.portfolioHaircutPct > 5.0) SondeColors.Crimson else SondeColors.Amber
                    )
                }

                if (report.usdPricingUnavailable || report.scannedTokenAccounts < report.totalTokenAccounts || report.unpricedCount > 0 || report.unquotedExitCount > 0) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(SondeColors.Amber.copy(alpha = 0.14f), RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 7.dp)
                    ) {
                        val usdNote = if (report.usdPricingUnavailable) "SOL/USD price unavailable (showing SOL values). " else ""
                        Text(
                            text = "${usdNote}Partial Coverage: scanned ${report.scannedTokenAccounts}/${report.totalTokenAccounts} token accounts · ${report.unpricedCount} unpriced · ${report.unquotedExitCount} unquoted.",
                            color = SondeColors.Amber,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }

                Text(
                    "Source: ${report.dataSource}",
                    color = SondeColors.TextMuted,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace
                )
            }

            Text(
                "HOLDINGS (${report.scannedTokenAccounts}/${report.totalTokenAccounts} · ${report.illiquidCount} ILLIQUID · ${report.unpricedCount} UNPRICED · ${report.toxicCount} TOXIC)",
                color = SondeColors.TextMuted,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace
            )

            report.positions.forEach { pos ->
                val statusColor = when (pos.status.lowercase()) {
                    "clean" -> SondeColors.Emerald
                    "hazard", "unpriced", "unquoted" -> SondeColors.Amber
                    else -> SondeColors.Crimson
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.Surface, RoundedCornerShape(14.dp))
                        .border(1.dp, SondeColors.Border, RoundedCornerShape(14.dp))
                        .clickable { onOpenTokenMri(pos.mint) }
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(pos.symbol, color = SondeColors.TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                            Text(
                                pos.status.uppercase(),
                                color = statusColor,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                        Text(
                            "${pos.tokenStandard} · Qty ${"%.2f".format(pos.uiAmount)}",
                            color = SondeColors.TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        val exitLabel = when {
                            pos.realExitValueUsd != null -> "Exit ${formatUsdCompact(pos.realExitValueUsd)}"
                            pos.realExitSolReturned != null -> "Exit ${"%.4f".format(pos.realExitSolReturned)} SOL"
                            else -> "Exit Unquoted"
                        }
                        Text(
                            text = exitLabel,
                            color = SondeColors.TextPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                        val paperLabel = pos.paperValueUsd?.let { "Paper ${formatUsdCompact(it)}" } ?: "Unpriced"
                        val cutLabel = pos.haircutPct?.let { " (-${"%.1f".format(it)}%)" }.orEmpty()
                        Text(
                            text = "$paperLabel$cutLabel",
                            color = if ((pos.haircutPct ?: 0.0) > 5.0) SondeColors.Crimson else SondeColors.TextMuted,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }
        }

        AttributionFooter()
    }
}

@Composable
private fun WalletStatBox(label: String, value: String, valueColor: Color) {
    Column(
        modifier = Modifier
            .background(SondeColors.SurfaceElevated, RoundedCornerShape(10.dp))
            .padding(horizontal = 10.dp, vertical = 7.dp)
    ) {
        Text(label, color = SondeColors.TextMuted, fontSize = 10.sp)
        Text(value, color = valueColor, fontSize = 12.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace)
    }
}
