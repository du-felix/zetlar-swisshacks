from decimal import Decimal

from django.db import models


class Invoice(models.Model):
    """
    Off-chain business state — the 'what' and 'who'. The XRP Ledger records the
    money movements (advance, FX, repayment), referenced here by tx hash + ids.

    Core idea: rich business data lives in Postgres, XRPL is the settlement +
    capital rail. See docs/01-architecture.md.

    Lifecycle: DRAFT → (finance) → FINANCED → (settle) → SETTLED. Financing
    originates an XLS-66 loan from the lender vault; the principal is advanced to
    the exporter, optionally converted USD→MXN through the AMM at payout.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        FINANCED = "financed", "Financed"
        SETTLED = "settled", "Settled"
        CANCELLED = "cancelled", "Cancelled"

    class Currency(models.TextChoices):
        USD = "USD", "US Dollar (RLUSD)"
        MXN = "MXN", "Mexican Peso"

    reference = models.CharField(max_length=64, unique=True)
    # The onboarded exporter who owns this invoice (null for legacy/seed-only rows).
    exporter = models.ForeignKey(
        "exporters.Exporter",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="invoices",
    )
    # Debtor = the US buyer/importer; creditor = the Mexican exporter.
    debtor_name = models.CharField(max_length=200)
    debtor_country = models.CharField(max_length=2, default="US")
    creditor_name = models.CharField(max_length=200)
    creditor_country = models.CharField(max_length=2, default="MX")
    amount = models.DecimalField(max_digits=20, decimal_places=2)  # face value, in `currency`
    currency = models.CharField(max_length=20, default="USD")      # invoice is denominated in USD

    # CFDI fiscal identifiers (Mexico). When present, the risk engine validates the
    # receivable against SAT's public service (vigente/cancelled/EFOS). See apps/risk.
    cfdi_uuid = models.CharField(max_length=36, blank=True)
    issuer_rfc = models.CharField(max_length=13, blank=True)   # emisor (seller)
    receiver_rfc = models.CharField(max_length=13, blank=True)  # receptor (buyer)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    due_date = models.DateField(null=True, blank=True)

    # Exporter (creditor) payout wallet on XRPL — where the advance lands.
    creditor_address = models.CharField(max_length=64, blank=True)
    # Fraction of face value advanced now (0.95 = front 95%, keep 5% as fee/discount).
    advance_rate = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.95"))
    # Which currency the exporter wants to be paid in (USD direct, or MXN via on-chain FX).
    payout_currency = models.CharField(max_length=8, choices=Currency.choices, default=Currency.USD)

    # --- set when financed ---
    financed_amount = models.DecimalField(  # USD principal advanced (the loan principal)
        max_digits=20, decimal_places=2, null=True, blank=True
    )
    payout_amount = models.DecimalField(  # amount actually delivered, in payout_currency
        max_digits=20, decimal_places=2, null=True, blank=True
    )
    fx_rate = models.DecimalField(  # MXN per USD applied (null when paid in USD)
        max_digits=12, decimal_places=6, null=True, blank=True
    )
    loan_id = models.CharField(max_length=80, blank=True)        # XLS-66 loan object id
    financing_tx_hash = models.CharField(max_length=80, blank=True)  # loan origination tx
    fx_tx_hash = models.CharField(max_length=80, blank=True)         # USD→MXN conversion tx

    # Collection (notified factoring): a dedicated USD virtual account number the
    # buyer remits to. Mocked in the demo; assigned on finance. The holdback is
    # face − advance, released to the exporter's CLABE at settlement.
    collection_account = models.CharField(max_length=64, blank=True)
    holdback_amount = models.DecimalField(
        max_digits=20, decimal_places=2, null=True, blank=True
    )
    notice_sent = models.BooleanField(default=False)  # notice of assignment to buyer

    # --- set when settled (buyer repayment at maturity) ---
    settlement_tx_hash = models.CharField(max_length=80, blank=True)

    # --- Tokenized receivable + fractional share collateral (XLS-33 MPT in Escrow) ---
    # The receivable is minted into `total_shares` shares; the exporter escrows
    # `pledged_shares` to the pool as collateral and keeps `retained_shares` as its
    # retained interest. The escrow is referenced by (escrow_owner, escrow_sequence)
    # and unlocked by the fulfillment (kept server-side, never serialized).
    class Collateral(models.TextChoices):
        NONE = "none", "Not tokenized"
        PLEDGED = "pledged", "Pledged (in escrow)"
        RELEASED = "released", "Released to exporter (repaid)"
        CLAIMED = "claimed", "Claimed by pool (defaulted)"

    token_issuance_id = models.CharField(max_length=80, blank=True)   # per-invoice MPT id
    total_shares = models.IntegerField(default=0)
    pledged_shares = models.IntegerField(default=0)      # escrowed to the pool as collateral
    retained_shares = models.IntegerField(default=0)     # kept by the exporter (skin in the game)
    escrow_owner_address = models.CharField(max_length=64, blank=True)
    escrow_sequence = models.IntegerField(null=True, blank=True)
    escrow_condition = models.CharField(max_length=80, blank=True)    # public PREIMAGE-SHA-256 condition
    escrow_fulfillment = models.CharField(max_length=80, blank=True)  # secret — NOT exposed via the API
    collateral_status = models.CharField(max_length=10, choices=Collateral.choices, default=Collateral.NONE)
    tokenize_tx_hash = models.CharField(max_length=80, blank=True)
    pledge_tx_hash = models.CharField(max_length=80, blank=True)
    collateral_tx_hash = models.CharField(max_length=80, blank=True)  # finish (claim) or cancel (release)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"{self.reference} — {self.amount} {self.currency} ({self.status})"
