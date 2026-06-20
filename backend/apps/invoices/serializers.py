from rest_framework import serializers

from .models import Invoice


class InvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Invoice
        # `escrow_fulfillment` is the secret that unlocks the collateral escrow —
        # it stays server-side and is NEVER exposed through the API.
        exclude = ["escrow_fulfillment"]
        # On-chain results + collection state are filled in by the finance/settle
        # actions, never the client. `exporter` IS client-writable (the owner id).
        read_only_fields = [
            "status",
            "financed_amount",
            "payout_amount",
            "fx_rate",
            "loan_id",
            "financing_tx_hash",
            "fx_tx_hash",
            "collection_account",
            "holdback_amount",
            "notice_sent",
            "settlement_tx_hash",
            "token_issuance_id",
            "total_shares",
            "pledged_shares",
            "retained_shares",
            "escrow_owner_address",
            "escrow_sequence",
            "escrow_condition",
            "collateral_status",
            "tokenize_tx_hash",
            "pledge_tx_hash",
            "collateral_tx_hash",
            "created_at",
            "updated_at",
        ]
