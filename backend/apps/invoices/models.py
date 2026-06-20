from decimal import Decimal

from django.db import models


class Invoice(models.Model):
    """
    Off-chain business state — the 'what' and 'who'. The XRP Ledger only records
    settlement (the 'money moved' event), referenced here via settlement_tx_hash.

    This is the core architectural idea: rich business data lives in Postgres,
    XRPL is the settlement rail. See docs/01-architecture.md.
    """

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        FINANCED = "financed", "Financed"
        SETTLED = "settled", "Settled"
        CANCELLED = "cancelled", "Cancelled"

    reference = models.CharField(max_length=64, unique=True)
    debtor_name = models.CharField(max_length=200)
    creditor_name = models.CharField(max_length=200)
    amount = models.DecimalField(max_digits=20, decimal_places=2)
    currency = models.CharField(max_length=20, default="RLUSD")

    # CFDI fiscal identifiers (Mexico). When present, the risk engine validates the
    # receivable against SAT's public service (vigente/cancelled/EFOS). See apps/risk.
    cfdi_uuid = models.CharField(max_length=36, blank=True)
    issuer_rfc = models.CharField(max_length=13, blank=True)   # emisor (seller)
    receiver_rfc = models.CharField(max_length=13, blank=True)  # receptor (buyer)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    due_date = models.DateField(null=True, blank=True)

    # Supplier (creditor) payout wallet on XRPL — where the advance is sent.
    creditor_address = models.CharField(max_length=64, blank=True)
    # Fraction of face value advanced to the supplier now (0.98 = 2% discount kept).
    advance_rate = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.98"))
    # Set when financed: the on-chain advance to the supplier.
    financed_amount = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True)
    financing_tx_hash = models.CharField(max_length=80, blank=True)

    # Link to the on-chain settlement (buyer repayment at maturity), if/when it happens.
    settlement_tx_hash = models.CharField(max_length=80, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"{self.reference} — {self.amount} {self.currency} ({self.status})"
