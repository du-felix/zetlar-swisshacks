"""
REST API for the risk engine. Thin views over :func:`services.assess_invoice`.

    GET  /api/risk/assessments/                  list all assessments
    GET  /api/risk/invoices/<id>/                get-or-compute one (read-through)
    POST /api/risk/invoices/<id>/assess/         (re)score; syncs advance rate
    POST /api/risk/invoices/<id>/import-cfdi/    re-pull CFDI feed, then rescore
    POST /api/risk/invoices/<id>/refresh-credit/ re-pull bureau feed, then rescore
"""
from __future__ import annotations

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
            sync_advance_rate=True,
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
        assessment = services.assess_invoice(
            invoice, refresh=(self.feed,), sync_advance_rate=True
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

        assessment = services.assess_invoice(
            invoice, refresh=("cfdi",), sync_advance_rate=True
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
