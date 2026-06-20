from django.db import models

from apps.invoices.models import Invoice


class RiskAssessment(models.Model):
    """
    The underwriting decision for one invoice — a read-through cache of the
    scorecard in :mod:`apps.risk.scoring`, plus the input signals it ran on and
    where each came from.

    Kept in its own app/table so the risk engine stays decoupled from the
    invoice business state (one-to-one with :class:`~apps.invoices.models.Invoice`).
    """

    class Decision(models.TextChoices):
        APPROVE = "APPROVE", "Approve"
        REVIEW = "REVIEW", "Review"
        DECLINE = "DECLINE", "Decline"

    invoice = models.OneToOneField(
        Invoice, on_delete=models.CASCADE, related_name="risk"
    )

    # Inputs the score ran on, and the provenance of each feed
    # ({"cfdi": "stub|live", "buyer_credit": ..., "sanctions": ..., "macro": ...}).
    inputs = models.JSONField(default=dict)
    data_sources = models.JSONField(default=dict)

    # Computed outputs (mirrors scoring.RiskResult for fast reads & admin).
    score = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    band = models.CharField(max_length=2, default="F")
    decision = models.CharField(
        max_length=10, choices=Decision.choices, default=Decision.DECLINE
    )
    recommended_advance_rate = models.DecimalField(
        max_digits=5, decimal_places=4, default=0
    )
    default_probability = models.DecimalField(max_digits=6, decimal_places=4, default=0)
    implied_apr = models.DecimalField(
        max_digits=7, decimal_places=4, null=True, blank=True
    )
    breakdown = models.JSONField(default=list)
    gates = models.JSONField(default=dict)
    reasons = models.JSONField(default=list)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"{self.invoice.reference}: {self.decision} ({self.score})"
