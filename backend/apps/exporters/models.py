from django.db import models


class Exporter(models.Model):
    """
    A Mexican exporter (the customer) onboarded to Float.

    Identity is by ``id`` — there is no real auth in the demo; the frontend keeps
    the active exporter id in localStorage. Each exporter gets a custodial XRPL
    wallet at signup so the on-chain advance, FX, and KYC credential have a home.

    SECURITY: ``seed`` is the account secret, stored here exactly like
    :class:`apps.xrpl_gateway.models.XrplWallet` stores it. This is acceptable
    ONLY because we operate on Devnet with no real value. For Mainnet, never store
    raw seeds — use a KMS/HSM or a non-custodial flow. See docs/07-security.md.
    """

    class KycStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        VERIFIED = "verified", "Verified"

    name = models.CharField(max_length=200)
    rfc = models.CharField(max_length=13)  # Mexican tax ID (RFC)
    email = models.EmailField()
    country = models.CharField(max_length=2, default="MX")

    # Custodial XRPL wallet created (faucet-funded) at signup.
    wallet_address = models.CharField(max_length=64, blank=True, db_index=True)
    seed = models.CharField(max_length=64, blank=True)  # Devnet only. Never expose via API.

    kyc_status = models.CharField(
        max_length=20, choices=KycStatus.choices, default=KycStatus.PENDING
    )
    # CredentialCreate tx hash from the on-chain XLS-70 KYC attestation.
    credential_tx = models.CharField(max_length=80, blank=True)
    # Payout bank account (CLABE for MXN / SPEI). Mock connect in the demo.
    bank_clabe = models.CharField(max_length=18, blank=True)
    onboarding_complete = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.name} ({self.rfc}) — {self.kyc_status}"
