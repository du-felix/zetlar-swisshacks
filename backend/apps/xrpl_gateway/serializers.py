from rest_framework import serializers

from .models import OnChainPayment, XrplWallet


class XrplWalletSerializer(serializers.ModelSerializer):
    """Public representation of a wallet. The `seed` is intentionally excluded."""

    class Meta:
        model = XrplWallet
        fields = ["id", "label", "address", "public_key", "network", "is_custodial", "created_at"]


class OnChainPaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = OnChainPayment
        fields = [
            "id",
            "tx_hash",
            "sender",
            "destination",
            "amount",
            "currency",
            "status",
            "engine_result",
            "created_at",
        ]
