from django.db import models


class XrplWallet(models.Model):
    """
    A custodial XRPL account managed by the backend.

    SECURITY: `seed` is the account secret. This is acceptable ONLY because we
    operate on Testnet with no real value. For Mainnet you must NOT store raw
    seeds in the database — use a KMS/HSM or a non-custodial flow (Xaman).
    See docs/07-security.md.
    """

    label = models.CharField(max_length=100, blank=True)
    address = models.CharField(max_length=64, unique=True, db_index=True)
    seed = models.CharField(max_length=64)  # Testnet only. Never expose via API.
    public_key = models.CharField(max_length=128, blank=True)
    network = models.CharField(max_length=20, default="testnet")
    is_custodial = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.label or 'wallet'} ({self.address[:8]}…)"


class OnChainPayment(models.Model):
    """A record of a Payment we submitted to the ledger (the settlement event)."""

    class Status(models.TextChoices):
        SUBMITTED = "submitted", "Submitted"
        VALIDATED = "validated", "Validated"
        FAILED = "failed", "Failed"

    tx_hash = models.CharField(max_length=80, unique=True, db_index=True)
    sender = models.CharField(max_length=64)
    destination = models.CharField(max_length=64)
    amount = models.DecimalField(max_digits=20, decimal_places=6)
    currency = models.CharField(max_length=40, default="XRP")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.SUBMITTED)
    engine_result = models.CharField(max_length=40, blank=True)
    raw_result = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.amount} {self.currency} → {self.destination[:8]}… ({self.status})"
