from rest_framework import serializers

from .models import RiskAssessment


class RiskAssessmentSerializer(serializers.ModelSerializer):
    invoice_reference = serializers.CharField(source="invoice.reference", read_only=True)
    invoice_status = serializers.CharField(source="invoice.status", read_only=True)

    class Meta:
        model = RiskAssessment
        fields = [
            "invoice",
            "invoice_reference",
            "invoice_status",
            "score",
            "band",
            "decision",
            "recommended_advance_rate",
            "default_probability",
            "implied_apr",
            "breakdown",
            "gates",
            "reasons",
            "data_sources",
            "inputs",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class AssessRequestSerializer(serializers.Serializer):
    """Optional analyst overrides accepted by POST /assess/ (all optional)."""

    overrides = serializers.DictField(required=False)
