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
    # XLS-33 MPToken issuance id representing the tokenized receivable (the "paper").
    receivable_mpt_id = models.CharField(max_length=80, blank=True)
    receivable_mint_tx_hash = models.CharField(max_length=80, blank=True)
    # "agent" when an autonomous agent originated the advance, "manual" otherwise.
    financed_by = models.CharField(max_length=16, blank=True)

    # --- set when settled (buyer repayment at maturity) ---
    settlement_tx_hash = models.CharField(max_length=80, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Audit timestamps: when the advance was originated / when the invoice settled.
    financed_at = models.DateTimeField(null=True, blank=True)
    settled_at = models.DateTimeField(null=True, blank=True)

    def save(self, *args, **kwargs):
        from django.utils import timezone

        if self.status == "financed" and self.financed_at is None:
            self.financed_at = timezone.now()
        if self.status == "settled" and self.settled_at is None:
            self.settled_at = timezone.now()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.reference} — {self.amount} {self.currency} ({self.status})"
