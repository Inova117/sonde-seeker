package app.sonde.seeker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.sonde.seeker.data.ConnectedWalletState
import app.sonde.seeker.data.SondeRepository
import app.sonde.seeker.data.SwapGuardEnvelopeModel
import app.sonde.seeker.data.TokenMriReportModel
import app.sonde.seeker.wallet.MwaWalletController
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SwapGuardSheet(
    report: TokenMriReportModel,
    wallet: ConnectedWalletState?,
    mwaController: MwaWalletController,
    activityResultSender: ActivityResultSender,
    onWalletConnected: (ConnectedWalletState) -> Unit,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var sizeSol by remember { mutableDoubleStateOf(1.0) }
    var slippageBps by remember { mutableIntStateOf(150) }
    var busy by remember { mutableStateOf(false) }
    var envelope by remember { mutableStateOf<SwapGuardEnvelopeModel?>(null) }
    var signature by remember { mutableStateOf<String?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    // Live 1-second expiry ticker whenever an envelope is prepared
    LaunchedEffect(envelope?.quoteId) {
        while (envelope != null) {
            nowMs = System.currentTimeMillis()
            delay(1000L)
        }
    }

    val presets = listOf(0.25, 0.5, 1.0, 2.0, 5.0)
    val hardBlocked = report.isUnsellableTrap ||
        report.forensics.isNonTransferable ||
        report.forensics.permanentDelegate != null ||
        report.forensics.defaultAccountStateFrozen

    val remainingSec = envelope?.let { ((it.quoteExpiresAtMs - nowMs) / 1000L).coerceAtLeast(0L) } ?: 0L
    val isExpired = envelope != null && remainingSec <= 0L

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = SondeColors.Surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "2-Step Bound Safe-Exit Swap · ${report.symbol}",
                color = SondeColors.TextPrimary,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = "Step 1 verifies fresh binary custody, full-hop routeFingerprint & exact-byte simulateTransaction (err: null, original blockhash). Step 2 confirms & signs via MWA 2.0.",
                color = SondeColors.TextMuted,
                fontSize = 11.sp
            )

            // Size selector
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                presets.forEach { preset ->
                    val selected = sizeSol == preset
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .background(
                                if (selected) SondeColors.TextPrimary else SondeColors.SurfaceElevated,
                                RoundedCornerShape(10.dp)
                            )
                            .clickable {
                                sizeSol = preset
                                envelope = null
                                errorMsg = null
                            }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "$preset",
                            color = if (selected) Color.Black else SondeColors.TextPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
            }

            // Slippage selector
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Max Slippage", color = SondeColors.TextMuted, fontSize = 11.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(50, 150, 300).forEach { bps ->
                        val active = slippageBps == bps
                        Text(
                            text = "${"%.1f".format(bps / 100.0)}%",
                            color = if (active) SondeColors.Emerald else SondeColors.TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Normal,
                            modifier = Modifier
                                .background(SondeColors.SurfaceElevated, RoundedCornerShape(8.dp))
                                .clickable {
                                    slippageBps = bps
                                    envelope = null
                                }
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                }
            }

            if (hardBlocked) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.Crimson.copy(alpha = 0.16f), RoundedCornerShape(12.dp))
                        .padding(12.dp)
                ) {
                    Text(
                        "403 GUARDRAIL_BLOCKED: Signing refused. Unsellable exit trap, DefaultAccountState=Frozen, NonTransferable, or PermanentDelegate detected.",
                        color = SondeColors.Crimson,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            // Wallet Connection Row
            if (wallet == null) {
                Button(
                    onClick = {
                        scope.launch {
                            errorMsg = null
                            mwaController.connect(activityResultSender)
                                .onSuccess {
                                    onWalletConnected(it)
                                    envelope = null
                                }
                                .onFailure { errorMsg = it.message }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = SondeColors.SurfaceElevated, contentColor = SondeColors.TextPrimary),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Connect Solana Wallet via MWA 2.0", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.SurfaceElevated, RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(wallet.walletLabel, color = SondeColors.Emerald, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    Text(shortAddress(wallet.publicKeyBase58, 6, 6), color = SondeColors.TextPrimary, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                }
            }

            // STEP 1: Prepare & Simulate (Never opens MWA directly!)
            if (!hardBlocked && (envelope == null || isExpired)) {
                Button(
                    enabled = !busy,
                    onClick = {
                        scope.launch {
                            busy = true
                            errorMsg = null
                            signature = null
                            val prepared = SondeRepository.prepareBoundGuardedSwap(
                                mint = report.mint,
                                connectedWallet = wallet?.publicKeyBase58,
                                solSize = sizeSol,
                                slippageBps = slippageBps
                            )
                            prepared.onSuccess { env ->
                                envelope = env
                                nowMs = System.currentTimeMillis()
                            }.onFailure { err ->
                                errorMsg = err.message
                            }
                            busy = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = SondeColors.Emerald, contentColor = Color.Black),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    if (busy) {
                        CircularProgressIndicator(color = Color.Black, modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                    } else {
                        Text(
                            text = if (wallet != null) {
                                "Step 1: Prepare & Simulate Exact Tx ($sizeSol SOL)"
                            } else {
                                "Step 1: Preview Quote (Connect Wallet to Sign)"
                            },
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            // Trader Consent Review Envelope Card
            envelope?.let { env ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.SurfaceElevated, RoundedCornerShape(14.dp))
                        .border(
                            1.dp,
                            if (env.isPreviewOnly || !env.preflightVerified || isExpired) SondeColors.Amber else SondeColors.Emerald,
                            RoundedCornerShape(14.dp)
                        )
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = if (env.isPreviewOnly) "UNVERIFIED_PREVIEW" else "CONSENT ENVELOPE · ${env.exitVerdict}",
                            color = if (env.isPreviewOnly || !env.preflightVerified) SondeColors.Amber else tierColor(env.exitVerdict),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = if (isExpired) "EXPIRED" else "Expires in ${remainingSec}s",
                            color = if (isExpired || remainingSec <= 5) SondeColors.Crimson else SondeColors.Emerald,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }

                    ConsentRow("Wallet", shortAddress(env.connectedWallet, 6, 6))
                    ConsentRow("Output Mint", shortAddress(env.mint, 6, 6))
                    ConsentRow("Input Amount", "$sizeSol SOL (${env.inputAmountLamports} lamports)")
                    ConsentRow(
                        "Slippage-Protected Floor",
                        "${env.minOutputAmountRaw} raw (${"%.2f".format(env.slippageBps / 100.0)}% slippageBps sent to /swap)"
                    )
                    ConsentRow("Round-Trip Loss", env.roundTripLossPct?.let { "-${"%.2f".format(it)}%" } ?: "—")
                    ConsentRow("Simulation", "${env.preflightStatus} (orig blockhash)")
                    ConsentRow("Route SHA-256", "${env.routeFingerprint.take(18)}…")
                    ConsentRow("TxDigest SHA-256", "${env.txMessageHash.take(18)}…")

                    if (env.routeHops.isNotEmpty()) {
                        Text(
                            "Route Hops: ${env.routeHops.joinToString(" → ")}",
                            color = SondeColors.TextMuted,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    if (env.isPreviewOnly) {
                        Text(
                            "Preview only (unconnected wallet). Connect your MWA 2.0 wallet and run Step 1 to obtain an err: null simulation before signing.",
                            color = SondeColors.Amber,
                            fontSize = 10.sp
                        )
                    }
                }

                // STEP 2: Explicit Trader Confirmation & MWA Sign (strictly disabled for UNVERIFIED_PREVIEW or expired!)
                if (!hardBlocked && !isExpired && signature == null) {
                    val canSign = wallet != null && !env.isPreviewOnly && env.preflightVerified && env.exitVerdict != "BLOCK"
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(
                            onClick = { envelope = null },
                            shape = RoundedCornerShape(14.dp),
                            border = androidx.compose.foundation.BorderStroke(1.dp, SondeColors.Border)
                        ) {
                            Text("Re-Quote", color = SondeColors.TextPrimary, fontSize = 12.sp)
                        }
                        Button(
                            enabled = !busy && canSign,
                            onClick = {
                                val activeWallet = wallet ?: return@Button
                                scope.launch {
                                    busy = true
                                    errorMsg = null
                                    mwaController.signAndSendGuardedSwap(
                                        sender = activityResultSender,
                                        activeWallet = activeWallet,
                                        envelope = env
                                    ).onSuccess { sig ->
                                        signature = sig
                                    }.onFailure { err ->
                                        errorMsg = err.message
                                    }
                                    busy = false
                                }
                            },
                            modifier = Modifier.weight(1f),
                            colors = ButtonDefaults.buttonColors(containerColor = SondeColors.Emerald, contentColor = Color.Black),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            if (busy) {
                                CircularProgressIndicator(color = Color.Black, modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                            } else {
                                Text(
                                    text = if (canSign) {
                                        "Step 2: Confirm & Sign via ${wallet?.walletLabel}"
                                    } else {
                                        "Connect Wallet & Verify (err: null) to Sign"
                                    },
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }

            signature?.let { sig ->
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.Emerald.copy(alpha = 0.14f), RoundedCornerShape(12.dp))
                        .padding(12.dp)
                ) {
                    Text("Signed & Broadcast! Sig: ${shortAddress(sig, 10, 10)}", color = SondeColors.Emerald, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                }
            }

            errorMsg?.let { err ->
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SondeColors.Crimson.copy(alpha = 0.14f), RoundedCornerShape(12.dp))
                        .padding(12.dp)
                ) {
                    Text(err, color = SondeColors.Crimson, fontSize = 11.sp)
                }
            }

            AttributionFooter()
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun ConsentRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, color = SondeColors.TextMuted, fontSize = 10.sp)
        Text(value, color = SondeColors.TextPrimary, fontSize = 10.sp, fontFamily = FontFamily.Monospace)
    }
}
