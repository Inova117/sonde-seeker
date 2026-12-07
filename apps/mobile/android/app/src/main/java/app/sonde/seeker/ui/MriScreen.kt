package app.sonde.seeker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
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
import app.sonde.seeker.data.FEATURED_MAINNET_PROBES
import app.sonde.seeker.data.TokenMriReportModel

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MriScreen(
    report: TokenMriReportModel?,
    loading: Boolean,
    error: String?,
    onScanMint: (String) -> Unit,
    onWatchMint: (TokenMriReportModel) -> Unit,
    onOpenSafeSwap: (TokenMriReportModel) -> Unit
) {
    var mintInput by remember(report?.mint) { mutableStateOf(report?.mint.orEmpty()) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Search Mint Input
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = mintInput,
                onValueChange = { mintInput = it },
                placeholder = { Text("Paste Solana Mint address…", color = SondeColors.TextMuted, fontSize = 12.sp) },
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
                onClick = { if (mintInput.isNotBlank()) onScanMint(mintInput.trim()) },
                colors = ButtonDefaults.buttonColors(containerColor = SondeColors.Emerald, contentColor = Color.Black),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.height(52.dp)
            ) {
                Icon(Icons.Default.Search, contentDescription = "Scan")
            }
        }

        // Featured Mainnet Probes (1-Tap)
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FEATURED_MAINNET_PROBES.forEach { probe ->
                Box(
                    modifier = Modifier
                        .background(SondeColors.Surface, RoundedCornerShape(10.dp))
                        .border(1.dp, SondeColors.Border, RoundedCornerShape(10.dp))
                        .clickable {
                            mintInput = probe.mint
                            onScanMint(probe.mint)
                        }
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                ) {
                    Text(
                        text = probe.label,
                        color = SondeColors.TextPrimary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }

        if (loading) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(18.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(18.dp))
                    .padding(32.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    CircularProgressIndicator(color = SondeColors.Emerald, modifier = Modifier.size(30.dp))
                    Spacer(Modifier.height(10.dp))
                    Text(
                        "Running live Solana RPC TLV + Jupiter Dual-Leg MRI…",
                        color = SondeColors.TextMuted,
                        fontSize = 12.sp
                    )
                }
            }
        }

        if (error != null) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Crimson.copy(alpha = 0.14f), RoundedCornerShape(14.dp))
                    .padding(12.dp)
            ) {
                Text(error, color = SondeColors.Crimson, fontSize = 12.sp)
            }
        }

        if (report != null && !loading) {
            val accent = tierColor(report.tier)

            // Hero Scorecard
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(20.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(20.dp))
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "${report.symbol} · ${report.name}",
                            color = SondeColors.TextPrimary,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = shortAddress(report.mint, 8, 8),
                            color = SondeColors.TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = "${report.survivalScore}",
                            color = accent,
                            fontSize = 32.sp,
                            fontWeight = FontWeight.ExtraBold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = report.tier,
                            color = accent,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    MetricChip("Price", formatUsdCompact(report.priceUsd))
                    MetricChip("Liquidity", formatUsdCompact(report.liquidityUsd))
                    MetricChip("1 SOL Loss", report.referenceLoss1SolPct?.let { "${"%.2f".format(it)}%" } ?: report.roundTripVerdict)
                }

                Text(
                    text = "Source: ${report.dataSource}",
                    color = SondeColors.TextMuted,
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace
                )
            }

            // Action Buttons (Safe-Exit Swap + Background Watch)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = { onOpenSafeSwap(report) },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (report.isUnsellableTrap || report.forensics.isNonTransferable) SondeColors.Crimson else SondeColors.Emerald,
                        contentColor = if (report.isUnsellableTrap || report.forensics.isNonTransferable) Color.White else Color.Black
                    ),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Default.SwapHoriz, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = if (report.isUnsellableTrap) "Exit Blocked" else "Safe-Exit Swap",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
                OutlinedButton(
                    onClick = { onWatchMint(report) },
                    shape = RoundedCornerShape(14.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, SondeColors.Border)
                ) {
                    Icon(Icons.Default.NotificationsActive, contentDescription = null, tint = SondeColors.Emerald, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Watch", color = SondeColors.TextPrimary, fontSize = 12.sp)
                }
            }

            // Round-Trip Exit Curve Card
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(18.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        "EMPIRICAL JUPITER ROUND-TRIP CURVE",
                        color = SondeColors.TextMuted,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        report.roundTripVerdict.uppercase(),
                        color = when (report.roundTripVerdict) {
                            "clean" -> SondeColors.Emerald
                            "moderate_slippage", "evidence_unavailable" -> SondeColors.Amber
                            else -> SondeColors.Crimson
                        },
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                }

                report.roundTripTiers.forEach { tier ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(SondeColors.SurfaceElevated, RoundedCornerShape(10.dp))
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            "${tier.solSize} SOL",
                            color = SondeColors.TextPrimary,
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.SemiBold
                        )
                        val label = when {
                            tier.sellBlocked -> "NO SELL ROUTE"
                            tier.errorKind == "upstream_error" -> "UPSTREAM UNAVAIL"
                            tier.roundTripLossPct != null -> "-${"%.2f".format(tier.roundTripLossPct)}% loss"
                            else -> "Unavailable"
                        }
                        val color = when {
                            tier.sellBlocked -> SondeColors.Crimson
                            tier.errorKind == "upstream_error" -> SondeColors.Amber
                            (tier.roundTripLossPct ?: 0.0) > 5.0 -> SondeColors.Crimson
                            (tier.roundTripLossPct ?: 0.0) > 2.0 -> SondeColors.Amber
                            else -> SondeColors.Emerald
                        }
                        Text(label, color = color, fontSize = 12.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
                    }
                }
            }

            // Binary Token-2022 Epoch-Aware Forensics & Preflight Scope
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(18.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Security, contentDescription = null, tint = SondeColors.Emerald, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            "BINARY MINT TLV & PREFLIGHT SCOPE",
                            color = SondeColors.TextMuted,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    val scopeLabel = if (report.preflight.isFullSwapSimulation) {
                        if (report.preflight.status == "ok") "SWAP SIM OK" else "SWAP REVERT"
                    } else {
                        "PROBE ONLY"
                    }
                    val scopeColor = if (report.preflight.isFullSwapSimulation && report.preflight.status == "ok") {
                        SondeColors.Emerald
                    } else {
                        SondeColors.Amber
                    }
                    Text(scopeLabel, color = scopeColor, fontSize = 10.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace)
                }

                ForensicRow("Token Standard", "${report.forensics.tokenStandard} (${if (report.forensics.tlvVerified) "TLV Verified" else "Unverified"})")
                ForensicRow("Program Owner", shortAddress(report.forensics.ownerProgramId, 6, 6))
                ForensicRow("Mint Authority", report.forensics.mintAuthority?.let { shortAddress(it) } ?: "Revoked ✓")
                ForensicRow("Freeze Authority", report.forensics.freezeAuthority?.let { shortAddress(it) } ?: "Revoked ✓")
                ForensicRow("Permanent Delegate", report.forensics.permanentDelegate?.let { "ACTIVE (${shortAddress(it)})" } ?: "None ✓")
                ForensicRow(
                    "Active TransferFee",
                    if (report.forensics.transferFeeBps > 0) {
                        "${report.forensics.transferFeeBps} bps (epoch ${report.forensics.clusterEpochUsed ?: "live"})"
                    } else {
                        "0 bps ✓"
                    }
                )
                ForensicRow("NonTransferable", if (report.forensics.isNonTransferable) "YES (Soulbound)" else "No ✓")
                ForensicRow("Default Frozen", if (report.forensics.defaultAccountStateFrozen) "YES (Frozen)" else "No ✓")
            }

            // Diagnostic Reasons
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SondeColors.Surface, RoundedCornerShape(18.dp))
                    .border(1.dp, SondeColors.Border, RoundedCornerShape(18.dp))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    "DIAGNOSTIC EVIDENCE",
                    color = SondeColors.TextMuted,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFamily = FontFamily.Monospace
                )
                report.reasons.forEach { reason ->
                    Text("• $reason", color = SondeColors.TextPrimary, fontSize = 12.sp)
                }
            }
        }

        AttributionFooter()
    }
}

@Composable
private fun MetricChip(label: String, value: String) {
    Column(
        modifier = Modifier
            .background(SondeColors.SurfaceElevated, RoundedCornerShape(10.dp))
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Text(label, color = SondeColors.TextMuted, fontSize = 10.sp)
        Text(value, color = SondeColors.TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace)
    }
}

@Composable
private fun ForensicRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, color = SondeColors.TextMuted, fontSize = 11.sp)
        Text(value, color = SondeColors.TextPrimary, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
    }
}
