"""
The verification gate every invoice passes before any advance.

``verify_invoice(invoice)`` runs three checks in order and returns a structured
:class:`VerificationDecision` — never a bare boolean:

  1. REAL & LIVE   — SAT/CFDI: Vigente, not (being) cancelled, issuer not EFOS.
  2. UNPLEDGED     — internal registry (fast path) then RUG: no prior assignment.
  3. OPEN          — PPD deferred receivable with no Complemento de Pago yet.

The function is PURE w.r.t. our state: it only reads. Committing a financing is a
separate, explicit, idempotent step (:func:`register_financing`) so verification
can be re-run any number of times (e.g. by the re-poll worker) with no side
effects. ``signals`` carries every raw sub-result so the risk model and the UI can
explain the decision.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal
from typing import Optional

from django.conf import settings

from .adapters import (
    CfdiRef,
    DjangoRegistryAdapter,
    DoubleFinanceError,
    PaymentAdapter,
    PaymentMethod,
    RegistryAdapter,
    RegistryRecord,
    RugAdapter,
    SatAdapter,
    StubPaymentAdapter,
    StubRugAdapter,
    StubSatAdapter,
)
from .adapters.sat import LiveSatAdapter


@dataclass
class InvoiceInput:
    """Everything the gate needs about one receivable."""

    cfdi: CfdiRef
    amount: Decimal
    currency: str = "MXN"
    declared_payment_method: PaymentMethod = PaymentMethod.PPD  # from the CFDI MetodoPago


@dataclass
class VerificationDecision:
    approved: bool
    reasons: list[str] = field(default_factory=list)
    signals: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {"approved": self.approved, "reasons": self.reasons, "signals": self.signals}


# --------------------------------------------------------------------------- #
# Adapter wiring (config-driven; defaults to stubs so dev/CI never hit network) #
# --------------------------------------------------------------------------- #
def _default_sat() -> SatAdapter:
    # Flip on with VERIFICATION_USE_LIVE_SAT=True once you trust outbound SOAP.
    if getattr(settings, "VERIFICATION_USE_LIVE_SAT", False):
        return LiveSatAdapter()
    return StubSatAdapter()


def default_adapters() -> dict:
    return {
        "sat": _default_sat(),
        "rug": StubRugAdapter(),          # TODO(real): LiveRugAdapter once endpoint configured
        "payment": StubPaymentAdapter(),  # TODO(real): authenticated Complemento de Pago feed
        "registry": DjangoRegistryAdapter(),
    }


def verify_invoice(
    invoice: InvoiceInput,
    *,
    sat: Optional[SatAdapter] = None,
    rug: Optional[RugAdapter] = None,
    payment: Optional[PaymentAdapter] = None,
    registry: Optional[RegistryAdapter] = None,
) -> VerificationDecision:
    defaults = None
    if sat is None or rug is None or payment is None or registry is None:
        defaults = default_adapters()
    sat = sat or defaults["sat"]
    rug = rug or defaults["rug"]
    payment = payment or defaults["payment"]
    registry = registry or defaults["registry"]

    reasons: list[str] = []
    signals: dict = {}
    approved = True
    uuid = invoice.cfdi.uuid

    # --- 1. REAL & LIVE: SAT / CFDI -------------------------------------- #
    sat_status = sat.consulta(invoice.cfdi)
    signals["sat"] = {
        "estado": sat_status.estado,
        "estatus_cancelacion": sat_status.estatus_cancelacion,
        "es_cancelable": sat_status.es_cancelable,
        "efos_flagged": sat_status.efos_flagged,
        "source": sat_status.source,
        "error": sat_status.error,
    }
    if sat_status.error or not sat_status.estado:
        approved = False
        reasons.append(f"SAT status unavailable — cannot verify the invoice is live ({sat_status.error}).")
    elif sat_status.is_cancelado:
        approved = False
        reasons.append("Invoice is CANCELADO at SAT.")
    elif sat_status.not_found:
        approved = False
        reasons.append("Invoice not found at SAT (No Encontrado).")
    elif sat_status.cancellation_in_process:
        approved = False
        reasons.append(f"Cancellation in process at SAT ({sat_status.estatus_cancelacion}).")
    if sat_status.efos_flagged:
        approved = False
        reasons.append("Issuer is EFOS-blacklisted (SAT art. 69-B — simulated operations).")

    # --- 2. UNPLEDGED: internal registry (fast path), then RUG ----------- #
    existing = registry.find_active(uuid)
    signals["registry"] = (
        {"active": True, "status": existing.status, "lender": existing.lender}
        if existing
        else {"active": False}
    )
    if existing:
        approved = False
        reasons.append(
            f"Already financed internally (status={existing.status}, lender={existing.lender})."
        )

    rug_result = rug.check(issuer_rfc=invoice.cfdi.issuer_rfc, invoice_uuid=uuid)
    signals["rug"] = {
        "pledged": rug_result.pledged,
        "holder": rug_result.holder,
        "garantia_folio": rug_result.garantia_folio,
        "source": rug_result.source,
    }
    if rug_result.pledged:
        approved = False
        reasons.append(
            f"RUG shows a prior security interest (holder={rug_result.holder}, "
            f"folio={rug_result.garantia_folio})."
        )

    # --- 3. OPEN: PPD vs PUE + Complemento de Pago ----------------------- #
    pay = payment.payment_state(invoice.cfdi, declared_method=invoice.declared_payment_method)
    signals["payment"] = {
        "method": pay.method.value,
        "complemento_found": pay.complemento_found,
        "outstanding_balance": str(pay.outstanding_balance) if pay.outstanding_balance is not None else None,
        "pay_date": pay.pay_date.isoformat() if pay.pay_date else None,
        "state": "open" if pay.is_open_receivable else "settled_or_immediate",
        "source": pay.source,
    }
    if pay.method == PaymentMethod.PUE:
        approved = False
        reasons.append("PUE invoice — paid in a single exhibition, not a deferred receivable.")
    elif pay.complemento_found:
        approved = False
        reasons.append("Already settled — a Complemento de Pago references this invoice.")

    if approved:
        reasons.append("All gates passed: SAT-live, EFOS-clean, unpledged, open PPD receivable.")

    return VerificationDecision(approved=approved, reasons=reasons, signals=signals)


# --------------------------------------------------------------------------- #
# Committing a financing — the idempotent write side                          #
# --------------------------------------------------------------------------- #
def register_financing(
    invoice: InvoiceInput,
    *,
    lender: str,
    registry: Optional[RegistryAdapter] = None,
    rug_aviso_ref: Optional[str] = None,
) -> tuple[bool, Optional[RegistryRecord], str]:
    """
    Atomically claim a receivable for financing. Idempotent and race-safe: the DB's
    partial unique constraint guarantees at most one ACTIVE record per UUID, so a
    duplicate (even concurrent) attempt returns ``(False, existing, reason)`` rather
    than creating a second advance.

    Returns ``(created, record, message)``.
    """
    registry = registry or DjangoRegistryAdapter()
    existing = registry.find_active(invoice.cfdi.uuid)
    if existing is not None:
        return False, existing, f"Already financed (lender={existing.lender}); no-op."

    record = RegistryRecord(
        invoice_uuid=invoice.cfdi.uuid,
        issuer_rfc=invoice.cfdi.issuer_rfc,
        recipient_rfc=invoice.cfdi.recipient_rfc,
        amount=invoice.amount,
        status="pending",
        lender=lender,
        rug_aviso_ref=rug_aviso_ref,
    )
    try:
        created = registry.register(record)
    except DoubleFinanceError as exc:
        # Lost a concurrent race — the constraint did its job.
        return False, registry.find_active(invoice.cfdi.uuid), str(exc)
    return True, created, "Financing registered."
