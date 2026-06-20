from rest_framework import serializers

from .models import AgentDecision, AgentPolicy


class AgentPolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentPolicy
        fields = [
            "enabled", "require_kyc", "require_spread", "min_score",
            "max_advance_per_invoice", "max_advance_per_cycle",
            "pool_cost_apr", "recovery_rate", "updated_at",
        ]
        read_only_fields = ["updated_at"]


class AgentDecisionSerializer(serializers.ModelSerializer):
    explorer_url = serializers.SerializerMethodField()

    class Meta:
        model = AgentDecision
        fields = [
            "id", "invoice", "invoice_reference", "action", "rule", "rationale",
            "inputs", "amount", "tx_hash", "loan_id", "mpt_issuance_id",
            "explorer_url", "trigger", "created_at",
        ]

    def get_explorer_url(self, obj):
        from django.conf import settings
        return f"{settings.XRPL_EXPLORER_TX_BASE}{obj.tx_hash}" if obj.tx_hash else None
