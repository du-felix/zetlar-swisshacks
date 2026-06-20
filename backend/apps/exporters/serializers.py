from django.conf import settings
from rest_framework import serializers

from .models import Exporter


class ExporterSerializer(serializers.ModelSerializer):
    """Public view of an exporter. The custodial ``seed`` is NEVER serialized."""

    credential_explorer_url = serializers.SerializerMethodField()

    class Meta:
        model = Exporter
        fields = [
            "id",
            "name",
            "rfc",
            "email",
            "country",
            "wallet_address",
            "kyc_status",
            "credential_tx",
            "credential_explorer_url",
            "bank_clabe",
            "onboarding_complete",
            "created_at",
        ]
        read_only_fields = [
            "wallet_address",
            "kyc_status",
            "credential_tx",
            "onboarding_complete",
            "created_at",
        ]

    def get_credential_explorer_url(self, obj: Exporter) -> str:
        if not obj.credential_tx:
            return ""
        return f"{settings.XRPL_EXPLORER_TX_BASE}{obj.credential_tx}"


class SignupSerializer(serializers.Serializer):
    """Payload for POST /exporters/signup/."""

    name = serializers.CharField(max_length=200)
    rfc = serializers.CharField(max_length=13)
    email = serializers.EmailField()


class BankSerializer(serializers.Serializer):
    """Payload for POST /exporters/<id>/bank/."""

    clabe = serializers.CharField(max_length=18)
