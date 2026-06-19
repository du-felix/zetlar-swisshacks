from rest_framework import viewsets

from .models import Invoice
from .serializers import InvoiceSerializer


class InvoiceViewSet(viewsets.ModelViewSet):
    """Standard CRUD for invoices: /api/invoices/ and /api/invoices/<id>/."""

    queryset = Invoice.objects.order_by("-created_at")
    serializer_class = InvoiceSerializer
