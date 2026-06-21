"""
State for the autonomous financing agent.

* :class:`AgentPolicy` — a single, editable row of institutional guardrails the
  agent operates within (kill switch, spending limits, compliance + spread
  requirements, and the cost-of-capital hurdle it prices against).
* :class:`AgentDecision` — an append-only audit trail. EVERY invoice the agent
  considers produces a row explaining what it did and exactly why, with the
  on-chain tx hashes when it acts. This is what makes the agent explainable
  on screen and auditable after the fact.
"""
from decimal import Decimal

from django.db import models

from apps.invoices.models import Invoice


class AgentPolicy(models.Model):
    """Editable guardrails for the agent. One active row (pk=1)."""

    enabled = models.BooleanField(default=True)

    # Compliance & credit guardrails.
    require_kyc = models.BooleanField(default=True)        # exporter must hold an on-chain credential
    require_spread = models.BooleanField(default=True)     # only fund risk-adjusted-profitable paper
    min_score = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("70"))

    # Spending limits (institutional control over an autonomous actor).
    max_advance_per_invoice = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("300000"))
    max_advance_per_cycle = models.DecimalField(max_digits=20, decimal_places=2, default=Decimal("500000"))

    # The cost of the cheapest compliant capital in the pool (annualized). The
    # agent funds only when an invoice's risk-adjusted return clears this hurdle.
    pool_cost_apr = models.DecimalField(max_digits=6, decimal_places=4, default=Decimal("0.0600"))
    # Assumed recovery on default = first-loss cover rate (see services.create_loan_broker).
    recovery_rate = models.DecimalField(max_digits=5, decimal_places=4, default=Decimal("0.0500"))

    # Single-flight lock: set while a cycle is executing so two overlapping ticks
    # (the polling loop and a manual POST /tick/) can't both run and double-spend
    # the per-cycle cap, each starting from a fresh budget. Reclaimable if older
    # than the stale window (crash safety). See engine.run_cycle.
    tick_running = models.BooleanField(default=False)
    tick_started_at = models.DateTimeField(null=True, blank=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "Agent policy"

    @classmethod
    def load(cls) -> "AgentPolicy":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self) -> str:
        return f"AgentPolicy(enabled={self.enabled}, cycle_limit={self.max_advance_per_cycle})"


class AgentDecision(models.Model):
    """One agent decision about one invoice — the explainable audit record."""

    class Action(models.TextChoices):
        ACTED = "ACTED", "Funded"          # originated the advance on-chain
        SETTLED = "SETTLED", "Settled"     # closed a matured advance on-chain
        SKIPPED = "SKIPPED", "Skipped"     # not eligible / nothing to do
        BLOCKED = "BLOCKED", "Blocked"     # a guardrail stopped it
        ERROR = "ERROR", "Error"           # on-chain / system failure

    invoice = models.ForeignKey(
        Invoice, on_delete=models.CASCADE, related_name="agent_decisions", null=True, blank=True
    )
    invoice_reference = models.CharField(max_length=64, blank=True)
    action = models.CharField(max_length=10, choices=Action.choices)
    rule = models.CharField(max_length=40)          # machine-readable rule code
    rationale = models.TextField()                  # plain-English "why"
    inputs = models.JSONField(default=dict)         # snapshot of the signals it reasoned over
    amount = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True)

    # On-chain proof (set when action == ACTED).
    tx_hash = models.CharField(max_length=80, blank=True)
    loan_id = models.CharField(max_length=80, blank=True)
    mpt_issuance_id = models.CharField(max_length=80, blank=True)

    trigger = models.CharField(max_length=16, default="loop")  # loop | tick | manual
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.created_at:%H:%M:%S} {self.action} {self.invoice_reference} [{self.rule}]"
