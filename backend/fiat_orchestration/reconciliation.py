"""Reconciliation engine: match incoming fiat to the expected invoice amount.

Outcomes:
  MATCHED   - within tolerance, settle.
  LATE      - within tolerance but past due_date; still settle, flagged.
  UNDERPAID - short beyond tolerance; hold for manual review.
  OVERPAID  - over beyond tolerance; hold for review (refund the excess).
  CURRENCY  - wrong currency landed; hold.

Only MATCHED / LATE are `settleable`. Everything else routes the intent to
EXCEPTION for a human.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from enum import Enum

from .config import OrchestrationConfig
from .domain import Money, PaymentIntent


class ReconStatus(str, Enum):
    MATCHED = "MATCHED"
    LATE = "LATE"
    UNDERPAID = "UNDERPAID"
    OVERPAID = "OVERPAID"
    CURRENCY = "CURRENCY"


@dataclass(frozen=True, slots=True)
class ReconOutcome:
    status: ReconStatus
    settleable: bool
    delta: Decimal          # received - expected (in expected currency, 0 if currency mismatch)
    reason: str


class Reconciler:
    def __init__(self, config: OrchestrationConfig) -> None:
        self.config = config

    def reconcile(self, intent: PaymentIntent, received: Money,
                  received_at: datetime) -> ReconOutcome:
        expected = intent.expected

        if received.currency is not expected.currency:
            return ReconOutcome(
                ReconStatus.CURRENCY, False, Decimal(0),
                f"currency mismatch: got {received.currency.value}, expected {expected.currency.value}",
            )

        delta = received.amount - expected.amount
        tolerance = max(
            self.config.recon_abs_tolerance,
            (expected.amount * self.config.recon_rel_tolerance),
        )

        if abs(delta) <= tolerance:
            late = intent.due_date is not None and received_at > intent.due_date
            if late:
                return ReconOutcome(ReconStatus.LATE, True, delta,
                                    "amount matched but received after due date")
            return ReconOutcome(ReconStatus.MATCHED, True, delta, "amount matched within tolerance")

        if delta < 0:
            return ReconOutcome(ReconStatus.UNDERPAID, False, delta,
                                f"underpaid by {abs(delta)} {expected.currency.value}")
        return ReconOutcome(ReconStatus.OVERPAID, False, delta,
                            f"overpaid by {delta} {expected.currency.value}")
