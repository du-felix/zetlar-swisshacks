from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.xrpl_gateway.models import XrplWallet

from . import financing
from .financing import FinancingError
from .models import Invoice
from .serializers import InvoiceSerializer


class InvoiceViewSet(viewsets.ModelViewSet):
    """
    CRUD for invoices plus the two money actions:

      POST /api/invoices/<id>/finance/   originate the advance on-chain
      POST /api/invoices/<id>/settle/    buyer repays at maturity → lender yield

    The actual on-chain logic lives in :mod:`apps.invoices.financing` so the
    autonomous agent funds invoices through the exact same path.
    """

    queryset = Invoice.objects.order_by("-created_at")
    serializer_class = InvoiceSerializer

    def perform_create(self, serializer):
        # In the demo the exporter submitting an invoice is our seeded custodial
        # wallet, so default the payout address to it when the client omits one.
        extra = {}
        if not serializer.validated_data.get("creditor_address"):
            exporter = XrplWallet.objects.filter(label="exporter").first()
            if exporter:
                extra["creditor_address"] = exporter.address
        serializer.save(**extra)

    @action(detail=True, methods=["post"])
    def finance(self, request, pk=None):
        """Advance the exporter against their invoice, on XRPL. See financing.finance_invoice."""
        invoice = self.get_object()
        try:
            result = financing.finance_invoice(invoice, financed_by="manual")
        except FinancingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:  # XRPL / network failure
            return Response(
                {"detail": f"On-chain financing failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})

    @action(detail=True, methods=["post"])
    def settle(self, request, pk=None):
        """Maturity: the US buyer pays; the exporter repays the loan → lender yield."""
        invoice = self.get_object()
        try:
            result = financing.settle_invoice(invoice)
        except FinancingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response(
                {"detail": f"Settlement failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})
