from rest_framework import serializers

from .models import Invoice


class InvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Invoice
        fields = "__all__"
        # On-chain results are filled in by the finance/settle actions, never the client.
        read_only_fields = [
            "status",
            "financed_amount",
            "payout_amount",
            "fx_rate",
            "loan_id",
            "financing_tx_hash",
            "fx_tx_hash",
            "settlement_tx_hash",
            "receivable_mpt_id",
            "receivable_mint_tx_hash",
            "financed_by",
            "created_at",
            "updated_at",
            "financed_at",
            "settled_at",
        ]
