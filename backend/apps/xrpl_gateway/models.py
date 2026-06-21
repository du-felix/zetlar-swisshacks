from django.core.serializers.json import DjangoJSONEncoder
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


class LendingPool(models.Model):
    """
    The demo's on-chain DeFi objects, created once at seed time:

      * an XLS-65 Single-Asset Vault (the lender liquidity pool, holds USD)
      * an XLS-66 Loan Broker attached to that vault (originates invoice advances)
      * an AMM market-maker account providing USD/MXN FX liquidity

    We persist their on-ledger ids/addresses so the API can read live state and
    originate loans against them. One row = one protocol deployment.
    """

    vault_id = models.CharField(max_length=80)        # XLS-65 vault object id
    loan_broker_id = models.CharField(max_length=80)  # XLS-66 loan-broker object id
    asset_currency = models.CharField(max_length=20, default="USD")
    issuer_address = models.CharField(max_length=64)  # the USD/MXN token issuer
    broker_address = models.CharField(max_length=64)  # vault + loan-broker owner
    mm_address = models.CharField(max_length=64, blank=True)  # AMM market maker
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def current(cls):
        return cls.objects.order_by("-created_at").first()

    def __str__(self) -> str:
        return f"LendingPool(vault={self.vault_id[:8]}…, broker={self.loan_broker_id[:8]}…)"


class Lender(models.Model):
    """A capital provider who has deposited the vault asset (USD) into the pool."""

    name = models.CharField(max_length=120)
    address = models.CharField(max_length=64)
    deposited = models.DecimalField(max_digits=20, decimal_places=2, default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.name} — {self.deposited} deposited"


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


class IdempotencyKey(models.Model):
    """
    Replay guard for money-moving POST endpoints. A client that retries a request
    (timeout, double-click, proxy replay) sends the same `Idempotency-Key`; the
    first call claims the (scope, key) row and stores its response, and every
    later call with that key returns the stored response instead of submitting a
    second on-chain payment. (scope, key) is unique so the claim is atomic.
    """

    scope = models.CharField(max_length=40)              # which endpoint (e.g. "payments")
    key = models.CharField(max_length=128)               # client-supplied idempotency key
    completed = models.BooleanField(default=False)        # response stored / request done
    response_status = models.IntegerField(default=0)
    response_json = models.JSONField(default=dict, blank=True, encoder=DjangoJSONEncoder)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("scope", "key")

    def __str__(self) -> str:
        return f"{self.scope}:{self.key} ({'done' if self.completed else 'pending'})"
