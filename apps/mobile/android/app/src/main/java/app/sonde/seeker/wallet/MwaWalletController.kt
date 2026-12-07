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
        activeWallet: ConnectedWalletState,
        envelope: SwapGuardEnvelopeModel
    ): Result<String> {
        // Hard client-side fail-closed checks right before invoking MWA
        if (envelope.isPreviewOnly) {
            return Result.failure(IllegalStateException("Refused: UNVERIFIED_PREVIEW cannot be signed via MWA."))
        }
        if (!envelope.preflightVerified) {
            return Result.failure(
                IllegalStateException(
                    "Refused: Exact-byte simulation did not pass with err: null (${envelope.preflightError ?: envelope.preflightStatus})."
                )
            )
        }
        if (envelope.exitVerdict == "BLOCK") {
            return Result.failure(IllegalStateException("Refused: SwapGuardEnvelope verdict is BLOCK."))
        }
        if (envelope.connectedWallet != activeWallet.publicKeyBase58) {
            return Result.failure(IllegalStateException("Refused: Active MWA wallet changed since Step 1 preparation."))
        }
        if (System.currentTimeMillis() > envelope.quoteExpiresAtMs) {
            return Result.failure(IllegalStateException("Refused: Bound quote expired (>25s). Re-run Step 1."))
        }

        val txBytes = Base64.decode(envelope.unsignedTxBase64, Base64.DEFAULT)
        val computedHash = SondeRepository.sha256Hex(txBytes)
        if (computedHash != envelope.txMessageHash) {
            return Result.failure(IllegalStateException("Refused: txMessageHash mismatch against preflighted bytes."))
        }

        return when (val result = walletAdapter.transact(sender) { authResult ->
            // Recheck quote expiry AFTER MWA authorization completes!
            if (System.currentTimeMillis() >= envelope.quoteExpiresAtMs) {
                throw IllegalStateException("Refused: Bound quote expired during MWA authorization (>25s). Re-run Step 1.")
            }
            // Require non-empty exact authorized account public-key match before signing!
            val authorizedBytes = authResult.accounts.firstOrNull()?.publicKey
                ?: throw IllegalStateException("Refused: MWA authorization returned zero accounts.")
            if (authorizedBytes.size != 32) {
                throw IllegalStateException("Refused: MWA authorization returned invalid public key length (${authorizedBytes.size}).")
            }
            val authorizedPubkey = BinaryTlvDecoder.encodeBase58(authorizedBytes)
            if (authorizedPubkey.isBlank() || authorizedPubkey != envelope.connectedWallet) {
                throw IllegalStateException("Refused: MWA authorized account ($authorizedPubkey) does not match preflighted wallet (${envelope.connectedWallet}).")
            }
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
