"""
The bridge: ``CanonicalInvoice`` → our ``Invoice`` row → underwriting → event.

This is the single function a connector calls to push an originated invoice into
the platform. It is idempotent on the CFDI UUID (a re-pull of the same invoice
updates, never duplicates) which is also our first, cheap double-financing guard
before the structural one in ``apps.verification``.

Flow:
    1. map CanonicalInvoice → Invoice (get-or-create by UUID/reference)
    2. (optional) run the verification gate — real/live/unpledged/open
    3. run risk underwriting via apps.risk.assess_invoice(sync_advance_rate=True)
    4. emit a FinancingEligibleEvent carrying the decision

Everything network-y downstream (SAT, credit bureau) is already stubbed-by-
default inside apps.risk / apps.verification, so this runs offline in dev/CI.
"""
from __future__ import annotations

from datetime import datetime, timezone

from .canonical import CanonicalInvoice
from .events import FinancingEligibleEvent, emit


def _invoice_kwargs(inv: CanonicalInvoice) -> dict:
    """Map the canonical model onto the writable fields of ``invoices.Invoice``."""
    # A stable, unique business key: prefer the CFDI UUID, else connector+external id.
    reference = inv.uuid or f"{inv.source_connector}:{inv.external_id}"
    return {
        "reference": reference[:64],
        "debtor_name": inv.recipient.name or inv.recipient.rfc,
        "debtor_country": inv.recipient.country or "US",
        "creditor_name": inv.issuer.name or inv.issuer.rfc,
        "creditor_country": inv.issuer.country or "MX",
        "amount": inv.total,
        "currency": inv.currency,
        "cfdi_uuid": inv.uuid[:36],
        "issuer_rfc": inv.issuer.rfc[:13],
        "receiver_rfc": inv.recipient.rfc[:13],
        "due_date": inv.due_date,
    }


def ingest_invoice(
    inv: CanonicalInvoice,
    *,
    run_verification: bool = True,
    auto_assess: bool = True,
    risk_overrides: dict | None = None,
) -> FinancingEligibleEvent:
    """
    Push one pulled invoice through the pipeline and return the event.

    Idempotent on the CFDI UUID / reference. Safe to call repeatedly (a re-pull
    refreshes the row and re-scores). Returns the FinancingEligibleEvent (also
    fanned out to subscribers via ``events.emit``).

    ``risk_overrides`` are passed straight to ``apps.risk.assess_invoice`` as
    analyst/manual signal overrides (highest precedence). Used e.g. to represent
    "this CFDI was validated in the PAC sandbox" when demoing offline against
    fabricated UUIDs that SAT cannot find.
    """
    # Imported lazily so this module can be imported without Django configured
    # (e.g. for unit-testing the mapping in isolation).
    from apps.invoices.models import Invoice

    kwargs = _invoice_kwargs(inv)
    invoice, _created = Invoice.objects.update_or_create(
        reference=kwargs["reference"],
        defaults={k: v for k, v in kwargs.items() if k != "reference"},
    )

    verified: bool | None = None
    if run_verification:
        verified = _run_verification(invoice, inv)

    decision = "PENDING"
    advance_rate = None
    band = ""
    reasons: list = []
    if auto_assess:
        decision, advance_rate, band, reasons = _run_assessment(invoice, risk_overrides)

    event = FinancingEligibleEvent(
        invoice=inv,
        invoice_id=invoice.pk,
        decision=decision,
        recommended_advance_rate=advance_rate,
        risk_band=band,
        reasons=reasons,
        verified=verified,
        emitted_at=datetime.now(timezone.utc),
    )
    return emit(event)


def _run_verification(invoice, inv: CanonicalInvoice) -> bool | None:
    """Run the real/live/unpledged/open gate. Tolerant if signatures drift."""
    try:
        from apps.verification.verifier import verify_invoice, InvoiceInput

        decision = verify_invoice(
            InvoiceInput(
                cfdi=inv.to_cfdi_ref(),
                amount=inv.total,
                declared_payment_method=inv.payment_method,
            )
        )
        return bool(getattr(decision, "approved", None))
    except Exception:  # noqa: BLE001 — verification is best-effort here; risk gates still apply
        import logging

        logging.getLogger(__name__).warning("verification gate skipped", exc_info=True)
        return None


def _run_assessment(invoice, overrides: dict | None = None) -> tuple[str, str | None, str, list]:
    """Run risk underwriting and pull the decision off the persisted assessment."""
    try:
        from apps.risk.services import assess_invoice

        # The scorecard is NOT the canonical writer of Invoice.advance_rate — the
        # verification/decisioning pipeline owns that. Persist the RiskAssessment
        # (and surface its recommendation in the event) without mutating the rate.
        assessment = assess_invoice(invoice, sync_advance_rate=False, overrides=overrides)
        return (
            str(getattr(assessment, "decision", "REVIEW")),
            str(getattr(assessment, "recommended_advance_rate", "")) or None,
            str(getattr(assessment, "band", "")),
            list(getattr(assessment, "reasons", []) or []),
        )
    except Exception:  # noqa: BLE001 — never let scoring failure sink origination
        import logging

        logging.getLogger(__name__).exception("risk assessment failed")
        return ("REVIEW", None, "", ["risk assessment unavailable"])
