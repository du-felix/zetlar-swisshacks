from rest_framework import serializers

from .models import Invoice, InvoiceConfirmation, KycDocument


class InvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Invoice
        # `escrow_fulfillment` is the secret that unlocks the collateral escrow —
        # it stays server-side and is NEVER exposed through the API.
        exclude = ["escrow_fulfillment"]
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
            "attestation_tx_hash",
            "attestation_hash",
            "contract_tx_hash",
            "contract_hash",
            "contract_accepted",
            "contract_accept_tx_hash",
            "default_tx_hash",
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
            "financed_at",
            "settled_at",
        ]


class KycDocumentSerializer(serializers.ModelSerializer):
    """Metadata + the file's public URL."""

    url = serializers.SerializerMethodField()

    class Meta:
        model = KycDocument
        fields = [
            "id", "subject", "exporter_name", "doc_type",
            "original_name", "content_type", "size", "uploaded_at", "url",
        ]
        read_only_fields = fields

    def get_url(self, obj) -> str | None:
        try:
            return obj.file.url
        except Exception:  # noqa: BLE001 — no MEDIA_URL / storage offline
            return None


class InvoiceConfirmationSerializer(serializers.ModelSerializer):
    """Operator-facing — includes signed state (but not the raw tokens)."""

    both_signed = serializers.BooleanField(read_only=True)
    is_complete = serializers.BooleanField(read_only=True)
    bank_required = serializers.BooleanField(read_only=True)

    class Meta:
        model = InvoiceConfirmation
        fields = [
            "status", "mode", "document_hash", "both_signed", "is_complete", "bank_required",
            "buyer_signer_name", "buyer_signed_at",
            "bank_signer_name", "bank_signed_at",
            "credential_type", "credential_tx_hash", "credential_accepted",
            "created_at", "updated_at",
        ]
