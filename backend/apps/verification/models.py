from django.db import models
from django.db.models import Q


class FinancedInvoice(models.Model):
    """
    Our internal ledger of receivables we have registered/financed — the fast,
    authoritative anti-double-financing record (checked before RUG).

    The structural guarantee lives in ``Meta.constraints``: a PARTIAL unique index
    over ``invoice_uuid`` restricted to ACTIVE statuses (pending|financed). The
    database itself makes a second active financing of the same CFDI impossible —
    a concurrent double-advance fails with an IntegrityError, not a race we have to
    reason about. Repaid/cancelled rows are excluded, so a UUID can be legitimately
    re-financed only after the prior financing closes out.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"        # registered, advance not yet released
        FINANCED = "financed", "Financed"     # advance released
        REPAID = "repaid", "Repaid"           # buyer settled; financing closed
        CANCELLED = "cancelled", "Cancelled"  # SAT-cancelled / clawed back

    ACTIVE_STATUSES = (Status.PENDING, Status.FINANCED)

    invoice_uuid = models.CharField(max_length=36, db_index=True)  # CFDI folio fiscal
    issuer_rfc = models.CharField(max_length=13)                   # emisor (exporter)
    recipient_rfc = models.CharField(max_length=13)                # receptor (buyer)
    amount = models.DecimalField(max_digits=20, decimal_places=2)
    currency = models.CharField(max_length=8, default="MXN")

    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    lender = models.CharField(max_length=120)  # which lender holds this financing

    # RUG "aviso preventivo" (pre-filing notice) reference, once we file our own
    # security interest. Blank until filed.
    rug_aviso_ref = models.CharField(max_length=120, blank=True)

    advance_amount = models.DecimalField(
        max_digits=20, decimal_places=2, null=True, blank=True
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    financed_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)  # repaid or cancelled

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["invoice_uuid"],
                condition=Q(status__in=["pending", "financed"]),
                name="uniq_active_financing_per_invoice_uuid",
            )
        ]
        indexes = [models.Index(fields=["issuer_rfc", "invoice_uuid"])]

    def __str__(self) -> str:
        return f"{self.invoice_uuid} [{self.status}] {self.amount} {self.currency} ← {self.lender}"


class VerificationRecord(models.Model):
    """
    Audit snapshot of the most recent ``verify_invoice`` run for one invoice — so
    every gate decision (and the raw signals behind it) is inspectable and
    replayable, not just a transient return value.
    """

    invoice = models.OneToOneField(
        "invoices.Invoice", on_delete=models.CASCADE, related_name="verification"
    )
    approved = models.BooleanField(default=False)
    reasons = models.JSONField(default=list)
    signals = models.JSONField(default=dict)

    # Denormalised quick-reads for list/admin views (full detail lives in signals).
    sat_estado = models.CharField(max_length=24, blank=True)
    rug_pledged = models.BooleanField(default=False)
    payment_state = models.CharField(max_length=32, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"{self.invoice.reference}: {'APPROVED' if self.approved else 'BLOCKED'}"
