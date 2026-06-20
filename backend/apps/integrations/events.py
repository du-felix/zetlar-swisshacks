"""
The event a connector emits when an invoice clears the cheap pre-screen and is
ready for underwriting — the seam between *origination* (this app) and
*decisioning* (``apps.verification`` + ``apps.risk``).

Connectors don't know about risk scoring or XRPL; they emit a
:class:`FinancingEligibleEvent` and the pipeline takes it from there. Subscribers
(metrics, partner callbacks, the embedded-UX offer push) register here.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Callable, Optional

from .canonical import CanonicalInvoice


@dataclass(frozen=True)
class FinancingEligibleEvent:
    """
    Emitted once a pulled invoice is deemed worth underwriting. Carries the
    canonical invoice plus the outcome of the in-pipeline assessment so a
    subscriber can immediately push an offer back into the partner tool.
    """

    invoice: CanonicalInvoice
    invoice_id: Optional[int] = None       # our Invoice PK once persisted
    decision: str = "PENDING"              # APPROVE | REVIEW | DECLINE | PENDING
    recommended_advance_rate: Optional[str] = None
    risk_band: str = ""
    reasons: list = field(default_factory=list)
    verified: Optional[bool] = None        # apps.verification gate result, if run
    emitted_at: Optional[datetime] = None

    @property
    def is_offerable(self) -> bool:
        """Only APPROVE (and optionally REVIEW) becomes an inline offer."""
        return self.decision == "APPROVE"


# --------------------------------------------------------------------------- #
# A tiny in-process subscriber bus. Kept deliberately minimal — production      #
# would use Django signals or a queue, but the contract is what matters here.   #
# --------------------------------------------------------------------------- #
_subscribers: list[Callable[[FinancingEligibleEvent], None]] = []


def subscribe(handler: Callable[[FinancingEligibleEvent], None]) -> None:
    """Register a handler invoked for every financing-eligible event."""
    if handler not in _subscribers:
        _subscribers.append(handler)


def emit(event: FinancingEligibleEvent) -> FinancingEligibleEvent:
    """Fan the event out to all subscribers (best-effort; a bad handler can't sink the rest)."""
    for handler in list(_subscribers):
        try:
            handler(event)
        except Exception:  # noqa: BLE001 — a subscriber must never break origination
            import logging

            logging.getLogger(__name__).exception("financing-eligible subscriber failed")
    return event
