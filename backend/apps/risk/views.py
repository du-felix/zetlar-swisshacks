"""
REST API for the risk engine. Thin views over :func:`services.assess_invoice`.

    GET  /api/risk/assessments/                  list all assessments
    GET  /api/risk/invoices/<id>/                get-or-compute one (read-through)
    POST /api/risk/invoices/<id>/assess/         (re)score; syncs advance rate
    POST /api/risk/invoices/<id>/import-cfdi/    re-pull CFDI feed, then rescore
    POST /api/risk/invoices/<id>/refresh-credit/ re-pull bureau feed, then rescore
"""
from __future__ import annotations

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.invoices.models import Invoice

from . import services
from .models import RiskAssessment
from .serializers import AssessRequestSerializer, RiskAssessmentSerializer


class AssessmentListView(generics.ListAPIView):
    queryset = RiskAssessment.objects.select_related("invoice").order_by("-updated_at")
    serializer_class = RiskAssessmentSerializer


class InvoiceRiskView(APIView):
    """GET the assessment for an invoice, computing & caching it on first read."""

    def get(self, request, invoice_id: int):
        invoice = get_object_or_404(Invoice, pk=invoice_id)
        assessment = RiskAssessment.objects.filter(invoice=invoice).first()
        if assessment is None:
            # Read-through: compute & cache, but never mutate the invoice on a GET.
            assessment = services.assess_invoice(invoice, sync_advance_rate=False)
        return Response(RiskAssessmentSerializer(assessment).data)


class AssessView(APIView):
    """(Re)compute the assessment and push the risk-priced advance rate onto the invoice."""

    def post(self, request, invoice_id: int):
        invoice = get_object_or_404(Invoice, pk=invoice_id)
        req = AssessRequestSerializer(data=request.data)
        req.is_valid(raise_exception=True)
        assessment = services.assess_invoice(
            invoice,
            overrides=req.validated_data.get("overrides"),
            # Scorecard is NOT the canonical writer of Invoice.advance_rate — the
            # rich verification/decisioning pipeline owns that. Persist the
            # RiskAssessment record only; do not overwrite the invoice rate.
            sync_advance_rate=False,
        )
        invoice.refresh_from_db()
        return Response(
            {
                "assessment": RiskAssessmentSerializer(assessment).data,
                "advance_rate": str(invoice.advance_rate),
                "invoice_status": invoice.status,
            },
            status=status.HTTP_200_OK,
        )


class _RefreshFeedView(APIView):
    """Base for the import buttons: re-pull one feed, rescore, sync the rate."""

    feed: str = ""

    def post(self, request, invoice_id: int):
        invoice = get_object_or_404(Invoice, pk=invoice_id)
        # Scorecard does not own Invoice.advance_rate (the verification pipeline
        # does); refresh the feed + RiskAssessment without touching the invoice.
        assessment = services.assess_invoice(
            invoice, refresh=(self.feed,), sync_advance_rate=False
        )
        invoice.refresh_from_db()
        return Response(
            {
                "assessment": RiskAssessmentSerializer(assessment).data,
                "advance_rate": str(invoice.advance_rate),
                "refreshed": self.feed,
            }
        )


class ImportCfdiView(APIView):
    """
    Validate the invoice against SAT's public CFDI service.

    Optional body persists the fiscal identifiers first, so a real receivable can
    be checked live: ``{"cfdi_uuid": "...", "issuer_rfc": "...", "receiver_rfc": "..."}``.
    Without identifiers it re-pulls the (stubbed) CFDI feed.
    """

    ID_FIELDS = ("cfdi_uuid", "issuer_rfc", "receiver_rfc")

    def post(self, request, invoice_id: int):
        invoice = get_object_or_404(Invoice, pk=invoice_id)
        updates = {f: str(request.data[f]).strip() for f in self.ID_FIELDS if request.data.get(f)}
        if updates:
            for f, v in updates.items():
                setattr(invoice, f, v)
            invoice.save(update_fields=[*updates.keys(), "updated_at"])

        # Scorecard does not own Invoice.advance_rate (the verification pipeline
        # does); refresh CFDI + RiskAssessment without touching the invoice.
        assessment = services.assess_invoice(
            invoice, refresh=("cfdi",), sync_advance_rate=False
        )
        invoice.refresh_from_db()
        return Response(
            {
                "assessment": RiskAssessmentSerializer(assessment).data,
                "advance_rate": str(invoice.advance_rate),
                "refreshed": "cfdi",
                "cfdi_source": assessment.data_sources.get("cfdi"),
                "sat": assessment.data_sources.get("cfdi_sat"),
                "sat_error": assessment.data_sources.get("cfdi_error"),
            }
        )


class RefreshCreditView(_RefreshFeedView):
    feed = "buyer_credit"


class ExporterHistoryView(APIView):
    """
    The exporter's on-chain credit history, decrypted — a platform-only view.

        GET /api/risk/exporters/<address>/history/

    Reads back the encrypted credit events Float anchored to this exporter's XRPL
    account (advances, repayments, defaults), decrypts them, and summarises the
    track record the underwriter reads. Proves the "shared ledger only we can fully
    read" story: the events are public and permanent on-chain, their contents are
    ours alone, and they directly move the score.
    """

    def get(self, request, address: str):
        from apps.xrpl_gateway import services

        try:
            events = services.read_credit_history(address)
        except Exception as exc:  # ledger unreachable
            return Response(
                {"detail": f"Could not read on-chain history: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        financed = [e for e in events if str(e["payload"].get("event", "")).upper() == "FINANCED"]
        repaid = [e for e in events if str(e["payload"].get("event", "")).upper() == "REPAID"]
        defaults = [e for e in events if str(e["payload"].get("event", "")).upper() == "DEFAULTED"]
        defaulted_amount = 0.0
        for e in defaults:
            try:
                defaulted_amount += float(e["payload"].get("amount") or 0)
            except (TypeError, ValueError):
                pass

        explorer = settings.XRPL_EXPLORER_TX_BASE
        return Response(
            {
                "address": address,
                "summary": {
                    "prior_deals": len(financed),
                    "repaid": len(repaid),
                    "defaults": len(defaults),
                    "defaulted_amount": round(defaulted_amount, 2),
                    "verdict": (
                        "prior default on record"
                        if defaults
                        else "clean track record" if repaid else "first-time borrower"
                    ),
                },
                "events": [
                    {
                        **e["payload"],
                        "tx_hash": e.get("tx_hash"),
                        "ledger_index": e.get("ledger_index"),
                        "explorer_url": f"{explorer}{e.get('tx_hash')}" if e.get("tx_hash") else None,
                    }
                    for e in events
                ],
            }
        )
