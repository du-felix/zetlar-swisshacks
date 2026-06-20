"""
REST API for the end-to-end underwriting pipeline — the single surface the
frontend / on-chain spine calls.

    POST /api/underwrite/invoices/<id>/   run verify→assess, persist, sync advance rate
    GET  /api/underwrite/invoices/<id>/   latest persisted underwriting result
"""
from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.invoices.models import Invoice
from apps.risk.models import UnderwritingDecision

from .models import VerificationRecord
from .pipeline import underwrite_invoice


def _serialize_persisted(invoice: Invoice) -> dict:
    v = getattr(invoice, "verification", None)
    u = getattr(invoice, "underwriting", None)
    if v is None and u is None:
        return {}
    return {
        "invoice": invoice.reference,
        "verification": {
            "approved": v.approved if v else None,
            "reasons": v.reasons if v else [],
            "signals": v.signals if v else {},
        },
        "decision": u.decision if u else None,
        "fundable": bool(u and u.verification_approved and u.decision == "APPROVE"),
        "advance_rate": float(u.advance_rate) if u else None,
        "limit": float(u.limit) if u else None,
        "expected_loss": float(u.expected_loss) if u else None,
        "priced_spread": float(u.priced_spread) if u else None,
        "requires_insurance": u.requires_insurance if u else None,
        "score": float(u.score) if u else None,
        "reasons": u.reasons if u else [],
        "breakdown": u.breakdown if u else {},
    }


class UnderwriteView(APIView):
    """POST = (re)run the pipeline; GET = read the latest persisted result."""

    def post(self, request, invoice_id: int):
        invoice = get_object_or_404(Invoice, pk=invoice_id)
        result = underwrite_invoice(invoice, sync_advance_rate=True)
        invoice.refresh_from_db()
        result["invoice_advance_rate"] = str(invoice.advance_rate)
        return Response(result)

    def get(self, request, invoice_id: int):
        invoice = get_object_or_404(Invoice, pk=invoice_id)
        data = _serialize_persisted(invoice)
        if not data:
            # Read-through: compute on first read (no advance-rate mutation on GET).
            data = underwrite_invoice(invoice, sync_advance_rate=False)
        return Response(data)
