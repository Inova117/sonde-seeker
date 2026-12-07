package app.sonde.seeker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object SondeColors {
    val OledBlack = Color(0xFF000000)
    val Surface = Color(0xFF0E0E10)
    val SurfaceElevated = Color(0xFF161619)
    val Border = Color(0x18FFFFFF)
    val TextPrimary = Color(0xFFFAFAFA)
    val TextMuted = Color(0xFF98989F)
    val Emerald = Color(0xFF00D084)
    val Amber = Color(0xFFF59E0B)
    val Crimson = Color(0xFFFF453A)
}

private val SondeColorScheme = darkColorScheme(
    primary = SondeColors.Emerald,
    onPrimary = Color.Black,
    background = SondeColors.OledBlack,
    onBackground = SondeColors.TextPrimary,
    surface = SondeColors.Surface,
    onSurface = SondeColors.TextPrimary,
    error = SondeColors.Crimson,
    onError = Color.White
)

@Composable
fun SondeTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = SondeColorScheme,
        content = content
    )
}

fun tierColor(tier: String): Color = when (tier.uppercase()) {
    "CLEAR", "ALLOW" -> SondeColors.Emerald
    "CAUTION", "WARN" -> SondeColors.Amber
    else -> SondeColors.Crimson
}

fun shortAddress(addr: String, head: Int = 5, tail: Int = 5): String {
    if (addr.length <= head + tail + 3) return addr
    return "${addr.take(head)}…${addr.takeLast(tail)}"
}

fun formatUsdCompact(value: Double?): String {
    if (value == null) return "—"
    return when {
        value >= 1_000_000_000 -> "$${"%.2f".format(value / 1_000_000_000)}B"
        value >= 1_000_000 -> "$${"%.2f".format(value / 1_000_000)}M"
        value >= 1_000 -> "$${"%.1f".format(value / 1_000)}K"
        value >= 1.0 -> "$${"%.2f".format(value)}"
        value > 0 -> "$${"%.6f".format(value)}"
        else -> "$0.00"
    }
}

@Composable
fun AttributionFooter(modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = "Data by CoinGecko API",
            color = SondeColors.TextMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            fontFamily = FontFamily.Monospace,
            modifier = Modifier
                .background(SondeColors.Surface, RoundedCornerShape(999.dp))
                .border(1.dp, SondeColors.Border, RoundedCornerShape(999.dp))
                .padding(horizontal = 12.dp, vertical = 5.dp)
        )
    }
}
