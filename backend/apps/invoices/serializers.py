from rest_framework import serializers

from .models import Invoice


class InvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Invoice
        fields = "__all__"
        read_only_fields = [
            "status",
            "financed_amount",
            "financing_tx_hash",
            "settlement_tx_hash",
            "created_at",
            "updated_at",
        ]
