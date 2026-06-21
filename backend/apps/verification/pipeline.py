"""
End-to-end underwriting pipeline: the single entry point the on-chain spine calls.

    underwrite_invoice(invoice) -> dict

Order of operations (the gate runs BEFORE the price):

    verify_invoice  ──►  [master gate]  ──►  assess_invoice  ──►  Invoice.advance_rate
    (SAT/RUG/registry/                       (buyer-anchored                (drives the
     payment state)                           credit model)                  XRPL finance)

Verification is the MASTER gate: it covers more than the credit model's three hard
gates (it also blocks already-financed, settled, and PUE invoices). So if
verification declines, the invoice is DECLINE/unfundable regardless of buyer
credit — we only price a receivable that cleared the gate. Both results are
persisted (``VerificationRecord`` + ``UnderwritingDecision``) for audit.
"""
from __future__ import annotations

from typing import Optional

from apps.invoices.models import Invoice
from apps.risk import connectors
from apps.risk.decisioning import (
    Buyer,
    Context,
    Exporter,
    InvoiceForAssessment,
    assess_invoice,
)
from apps.risk.decisioning import AssessmentResult
from apps.risk.models import UnderwritingDecision

from .adapters import CfdiRef, PaymentMethod
from .models import VerificationRecord
from .verifier import InvoiceInput, verify_invoice


def _cfdi_ref(invoice: Invoice) -> CfdiRef:
    return CfdiRef(
        issuer_rfc=invoice.issuer_rfc,
        recipient_rfc=invoice.receiver_rfc,
        total=str(invoice.amount),
        uuid=invoice.cfdi_uuid,
        seal_last8="",
    )


def _build_parties(invoice: Invoice) -> tuple[Buyer, Exporter]:
    """Assemble buyer/exporter from the (stubbed, deterministic) data feeds."""
    credit = connectors.fetch_buyer_credit(debtor_name=invoice.debtor_name)
    hist = connectors._stub_seller_history(invoice.reference, invoice.creditor_name)
    # The exporter's OWN track record with us, read straight off the XRP Ledger.
    platform = connectors.fetch_platform_history(
        creditor_address=invoice.creditor_address, creditor_name=invoice.creditor_name
    )
    buyer = Buyer(
        name=invoice.debtor_name,
        credit_score=credit["buyer_credit_score"],
        payment_history_dbt=credit["buyer_days_beyond_terms"],
        confirmed=hist["buyer_confirmed"],
        financials_available=True,
    )
    exporter = Exporter(
        name=invoice.creditor_name,
        tenure_months=hist["seller_tenure_months"],
        exports_per_year=12,
        cfdi_history_depth=50,
        prior_deals=platform.get("platform_prior_deals", 0),
        prior_repaid=platform.get("platform_prior_repaid", 0),
        prior_defaults=platform.get("platform_prior_defaults", 0),
        defaulted_amount=platform.get("platform_defaulted_amount", 0.0),
    )
    return buyer, exporter


def underwrite_invoice(
    invoice: Invoice,
    *,
    adapters: Optional[dict] = None,
    buyer: Optional[Buyer] = None,
    exporter: Optional[Exporter] = None,
    context: Optional[Context] = None,
    persist: bool = True,
    sync_advance_rate: bool = True,
) -> dict:
    """
    Run the full pipeline for one invoice.

    ``adapters`` (sat/rug/payment/registry) are passed through to ``verify_invoice``
    — used by the demo seed to drive deterministic scenarios. Returns a combined
    dict ready to serialize to the frontend / on-chain spine.
    """
    adapters = adapters or {}

    # 1. Verify (master gate).
    inv_in = InvoiceInput(
        cfdi=_cfdi_ref(invoice),
        amount=invoice.amount,
        currency=invoice.currency,
        declared_payment_method=PaymentMethod.PPD,
    )
    vdecision = verify_invoice(inv_in, **adapters)

    # 2. Price — only meaningful if the gate passed. Build parties once (each
    # call does real XRPL reads), only when a caller hasn't supplied them.
    if buyer is None or exporter is None:
        bp = _build_parties(invoice)
        buyer = buyer or bp[0]
        exporter = exporter or bp[1]
    ctx = context or Context()

    inv_assess = InvoiceForAssessment.from_verification(invoice.amount, vdecision)
    if vdecision.approved:
        result = assess_invoice(inv_assess, buyer, exporter, ctx)
    else:
        # Blocked at the gate → DECLINE without pricing; surface why (cause first).
        cause = vdecision.reasons[0] if vdecision.reasons else "failed verification"
        result = AssessmentResult(
            decision="DECLINE", advance_rate=0.0, limit=0.0, expected_loss=0.0,
            priced_spread=0.0, requires_insurance=False, score=0.0,
            reasons=[f"Blocked at verification — {cause}"] + vdecision.reasons[1:],
            breakdown={"blocked_at": "verification"},
        )

    # 3. Persist audit records + sync the advance rate onto the invoice.
    if persist:
        sat = vdecision.signals.get("sat", {})
        VerificationRecord.objects.update_or_create(
            invoice=invoice,
            defaults={
                "approved": vdecision.approved,
                "reasons": vdecision.reasons,
                "signals": vdecision.signals,
                "sat_estado": sat.get("estado") or "",
                "rug_pledged": vdecision.signals.get("rug", {}).get("pledged", False),
                "payment_state": vdecision.signals.get("payment", {}).get("state", ""),
            },
        )
        UnderwritingDecision.objects.update_or_create(
            invoice=invoice,
            defaults={
                "verification_approved": vdecision.approved,
                "decision": result.decision,
                "score": round(result.score, 2),
                "advance_rate": result.advance_rate,
                "limit": result.limit,
                "expected_loss": result.expected_loss,
                "priced_spread": result.priced_spread,
                "requires_insurance": result.requires_insurance,
                "reasons": result.reasons,
                "breakdown": result.breakdown,
            },
        )

    if (
        sync_advance_rate
        and result.decision == "APPROVE"
        and invoice.status == Invoice.Status.DRAFT
        and result.advance_rate > 0
    ):
        from decimal import ROUND_HALF_UP, Decimal

        # Quantise to 4dp to match Invoice.advance_rate (DecimalField
        # max_digits=5, decimal_places=4); mirrors risk.scoring._advance_rate.
        invoice.advance_rate = Decimal(str(result.advance_rate)).quantize(
            Decimal("0.0001"), rounding=ROUND_HALF_UP
        )
        invoice.save(update_fields=["advance_rate", "updated_at"])

    return {
        "invoice": invoice.reference,
        "verification": vdecision.to_dict(),
        "decision": result.decision,
        "fundable": vdecision.approved and result.decision == "APPROVE",
        "advance_rate": result.advance_rate,
        "limit": result.limit,
        "expected_loss": result.expected_loss,
        "priced_spread": result.priced_spread,
        "requires_insurance": result.requires_insurance,
        "score": result.score,
        "reasons": result.reasons,
        "breakdown": result.breakdown,
    }
