from decimal import Decimal

from django.conf import settings
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import XrplWallet

from .models import Invoice
from .serializers import InvoiceSerializer


class InvoiceViewSet(viewsets.ModelViewSet):
    """CRUD for invoices, plus POST /api/invoices/<id>/finance/ to fund one on-chain."""

    queryset = Invoice.objects.order_by("-created_at")
    serializer_class = InvoiceSerializer

    @action(detail=True, methods=["post"])
    def finance(self, request, pk=None):
        """
        Advance the supplier their money now: the platform vault sends the
        discounted amount to the invoice's creditor wallet in our USD stablecoin,
        on XRPL, and we record the settlement. This is the demo's money shot.
        """
        invoice = self.get_object()
        if invoice.status != Invoice.Status.DRAFT:
            return Response(
                {"detail": f"Invoice is not awaiting financing (status: {invoice.status})."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not invoice.creditor_address:
            return Response(
                {"detail": "Invoice has no creditor_address to pay."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        currency = settings.XRPL_STABLECOIN_CURRENCY
        try:
            vault = XrplWallet.objects.get(label="vault")
            issuer = XrplWallet.objects.get(label="issuer")
        except XrplWallet.DoesNotExist:
            return Response(
                {"detail": "Demo not seeded — run `python manage.py seed_demo`."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        advance = (invoice.amount * invoice.advance_rate).quantize(Decimal("0.01"))
        try:
            result = services.send_iou(
                vault.seed, invoice.creditor_address, currency, issuer.address, advance
            )
            supplier_balance = services.iou_balance(
                invoice.creditor_address, currency, issuer.address
            )
        except Exception as exc:  # XRPL / network failure
            return Response(
                {"detail": f"On-chain financing failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if not result.validated:
            return Response(
                {"detail": f"Transaction not validated: {result.engine_result}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        invoice.status = Invoice.Status.FINANCED
        invoice.financed_amount = advance
        invoice.financing_tx_hash = result.tx_hash
        invoice.save(
            update_fields=["status", "financed_amount", "financing_tx_hash", "updated_at"]
        )

        return Response(
            {
                "invoice": InvoiceSerializer(invoice).data,
                "advance_amount": str(advance),
                "currency": currency,
                "tx_hash": result.tx_hash,
                "explorer_url": f"{settings.XRPL_EXPLORER_TX_BASE}{result.tx_hash}",
                "vault_address": vault.address,
                "supplier_address": invoice.creditor_address,
                "supplier_balance_usd": str(supplier_balance),
                # On-chain proof — read straight from the validated ledger result.
                "network": settings.XRPL_NETWORK,
                "ledger_index": result.raw.get("ledger_index"),
                "validated": result.validated,
                "engine_result": result.engine_result,
            }
        )
