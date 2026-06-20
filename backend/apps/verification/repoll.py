"""
Post-advance lifecycle monitoring for an already-financed invoice. Two events:

  • CANCELLATION — SAT flips the invoice to Cancelado / in-process / newly-EFOS
    AFTER we advanced. ``repoll_invoice`` / ``handle_cancellation_event`` mark the
    record ``cancelled`` and return ``recourse_required=True`` so the financing
    layer can claw back / pursue the exporter under the recourse clause.
  • SETTLEMENT — a Complemento de Pago referencing the UUID appears, meaning the
    buyer paid. ``check_settlement`` marks the record ``repaid`` and captures the
    pay date, amount, and DoctoRelacionado outstanding balance.

Both are pull-based (run on a schedule — SAT/PAC expose no push) with a webhook
hook for out-of-band provider notifications. We always RE-VERIFY against the
source rather than trusting a webhook payload.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal
from typing import Optional

from .adapters import (
    CfdiRef,
    DjangoRegistryAdapter,
    PaymentAdapter,
    PaymentMethod,
    RegistryAdapter,
    SatAdapter,
    StubPaymentAdapter,
)
from .verifier import _default_sat


@dataclass
class RepollResult:
    invoice_uuid: str
    still_valid: bool
    recourse_required: bool
    reasons: list[str] = field(default_factory=list)
    signals: dict = field(default_factory=dict)


def _evaluate(cfdi: CfdiRef, *, sat: SatAdapter, registry: RegistryAdapter) -> RepollResult:
    status = sat.consulta(cfdi)
    reasons: list[str] = []
    signals = {
        "estado": status.estado,
        "estatus_cancelacion": status.estatus_cancelacion,
        "efos_flagged": status.efos_flagged,
        "source": status.source,
        "error": status.error,
    }

    invalidated = status.is_cancelado or status.cancellation_in_process or status.efos_flagged
    if status.error or not status.estado:
        # Inconclusive re-poll: leave the financing untouched, flag for retry.
        return RepollResult(
            invoice_uuid=cfdi.uuid,
            still_valid=True,
            recourse_required=False,
            reasons=[f"Re-poll inconclusive ({status.error}); will retry."],
            signals=signals,
        )

    if invalidated:
        if status.is_cancelado:
            reasons.append("SAT flipped the invoice to CANCELADO after advance.")
        if status.cancellation_in_process:
            reasons.append(f"Cancellation in process at SAT ({status.estatus_cancelacion}).")
        if status.efos_flagged:
            reasons.append("Issuer became EFOS-blacklisted after advance.")
        registry.set_status(cfdi.uuid, "cancelled")
        return RepollResult(
            invoice_uuid=cfdi.uuid,
            still_valid=False,
            recourse_required=True,
            reasons=reasons,
            signals=signals,
        )

    return RepollResult(
        invoice_uuid=cfdi.uuid,
        still_valid=True,
        recourse_required=False,
        reasons=["Still Vigente at SAT."],
        signals=signals,
    )


def repoll_invoice(
    cfdi: CfdiRef,
    *,
    sat: Optional[SatAdapter] = None,
    registry: Optional[RegistryAdapter] = None,
) -> RepollResult:
    """Re-check one financed invoice against SAT and apply recourse if cancelled."""
    return _evaluate(
        cfdi,
        sat=sat or _default_sat(),
        registry=registry or DjangoRegistryAdapter(),
    )


def handle_cancellation_event(
    cfdi: CfdiRef,
    *,
    sat: Optional[SatAdapter] = None,
    registry: Optional[RegistryAdapter] = None,
) -> RepollResult:
    """
    Webhook hook: a PAC/aggregator told us this invoice may have changed. We
    re-verify against SAT (don't trust the payload) and apply recourse if needed.

    TODO(real): mount behind an authenticated endpoint and verify the provider's
    signature before calling this.
    """
    return repoll_invoice(cfdi, sat=sat, registry=registry)


@dataclass
class SettlementResult:
    invoice_uuid: str
    settled: bool
    paid_amount: Optional[Decimal] = None
    pay_date: Optional[str] = None
    outstanding_balance: Optional[Decimal] = None
    reasons: list[str] = field(default_factory=list)


def check_settlement(
    cfdi: CfdiRef,
    *,
    declared_method: PaymentMethod = PaymentMethod.PPD,
    payment: Optional[PaymentAdapter] = None,
    registry: Optional[RegistryAdapter] = None,
) -> SettlementResult:
    """
    Detect a Complemento de Pago for a financed invoice and, if found, mark the
    internal record ``repaid`` — capturing pay date, amount and the DoctoRelacionado
    outstanding balance. Run alongside the cancellation re-poll over active records.
    """
    payment = payment or StubPaymentAdapter()
    registry = registry or DjangoRegistryAdapter()

    state = payment.payment_state(cfdi, declared_method=declared_method)
    if not state.complemento_found:
        return SettlementResult(
            invoice_uuid=cfdi.uuid,
            settled=False,
            reasons=["No Complemento de Pago yet — receivable still open."],
        )

    registry.set_status(cfdi.uuid, "repaid")
    return SettlementResult(
        invoice_uuid=cfdi.uuid,
        settled=True,
        paid_amount=state.paid_amount,
        pay_date=state.pay_date.isoformat() if state.pay_date else None,
        outstanding_balance=state.outstanding_balance,
        reasons=[
            f"Complemento de Pago found — receivable settled "
            f"(paid {state.paid_amount}, balance {state.outstanding_balance}); marked repaid."
        ],
    )
