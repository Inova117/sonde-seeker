package app.sonde.seeker.wallet

import android.net.Uri
import android.util.Base64
import app.sonde.seeker.data.BinaryTlvDecoder
import app.sonde.seeker.data.ConnectedWalletState
import app.sonde.seeker.data.SondeRepository
import app.sonde.seeker.data.SwapGuardEnvelopeModel
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender
import com.solana.mobilewalletadapter.clientlib.ConnectionIdentity
import com.solana.mobilewalletadapter.clientlib.MobileWalletAdapter
import com.solana.mobilewalletadapter.clientlib.Solana
import com.solana.mobilewalletadapter.clientlib.TransactionResult

class MwaWalletController {
    private val walletAdapter = MobileWalletAdapter(
        connectionIdentity = ConnectionIdentity(
            identityUri = Uri.parse("https://sonde.app"),
            iconUri = Uri.parse("favicon.ico"),
            identityName = "SONDE Exit-MRI"
        )
    ).apply {
        blockchain = Solana.Mainnet
    }

    suspend fun connect(sender: ActivityResultSender): Result<ConnectedWalletState> {
        return when (val result = walletAdapter.connect(sender)) {
            is TransactionResult.Success -> {
                val auth = result.authResult
                val account = auth.accounts.firstOrNull()
                    ?: return Result.failure(IllegalStateException("MWA wallet returned zero accounts."))
                val pubkeyBase58 = BinaryTlvDecoder.encodeBase58(account.publicKey)
                val uriBase = auth.walletUriBase?.toString()
                // Report actual connected wallet label or URI host — NEVER hardcode "Seeker Seed Vault"
                val label = account.accountLabel?.takeIf { it.isNotBlank() }
                    ?: auth.walletUriBase?.host?.takeIf { it.isNotBlank() }
                    ?: "MWA 2.0 Wallet"
                Result.success(
                    ConnectedWalletState(
                        publicKeyBase58 = pubkeyBase58,
                        walletLabel = label,
                        walletUriBase = uriBase,
                        authToken = auth.authToken
                    )
                )
            }

            is TransactionResult.NoWalletFound -> {
                Result.failure(
                    IllegalStateException(
                        "No Solana MWA 2.0 wallet detected on device. Install Seed Vault, Phantom, or Solflare."
                    )
                )
            }

            is TransactionResult.Failure -> {
                Result.failure(IllegalStateException(result.message, result.e))
            }
        }
    }

    suspend fun signAndSendGuardedSwap(
        sender: ActivityResultSender,
        envelope: SwapGuardEnvelopeModel
    ): Result<String> {
        // Hard client-side cryptographic checks before handing bytes to MWA
        if (envelope.exitVerdict == "BLOCK") {
            return Result.failure(IllegalStateException("Refused: SwapGuardEnvelope verdict is BLOCK."))
        }
        if (System.currentTimeMillis() > envelope.quoteExpiresAtMs) {
            return Result.failure(IllegalStateException("Refused: Bound quote expired (>25s). Refresh quote."))
        }
        val txBytes = Base64.decode(envelope.unsignedTxBase64, Base64.DEFAULT)
        val computedHash = SondeRepository.sha256Hex(txBytes)
        if (computedHash != envelope.txMessageHash) {
            return Result.failure(IllegalStateException("Refused: txMessageHash mismatch against preflighted bytes."))
        }

        return when (val result = walletAdapter.transact(sender) {
            signAndSendTransactions(arrayOf(txBytes))
        }) {
            is TransactionResult.Success -> {
                val sigBytes = result.payload.signatures.firstOrNull()
                    ?: return Result.failure(IllegalStateException("MWA returned empty signature list."))
                Result.success(BinaryTlvDecoder.encodeBase58(sigBytes))
            }

            is TransactionResult.NoWalletFound -> {
                Result.failure(IllegalStateException("No Solana MWA 2.0 wallet available to sign transaction."))
            }

            is TransactionResult.Failure -> {
                Result.failure(IllegalStateException(result.message, result.e))
            }
        }
    }
}
