from rest_framework import serializers

from .models import EngineRun, JuniorLender, StructuredPool


class StructuredPoolSerializer(serializers.ModelSerializer):
    class Meta:
        model = StructuredPool
        fields = [
            "id", "name", "junior_issuance_id", "junior_issuer_address",
            "target_leverage", "senior_coupon_apr", "gross_spread_apr", "mgmt_fee_apr",
            "advance_rate", "base_default_prob", "recovery_rate", "correlation",
            "stress_default_mult", "max_buyer_concentration", "cycle_days", "avg_invoice_face",
            "created_at",
        ]


class JuniorLenderSerializer(serializers.ModelSerializer):
    class Meta:
        model = JuniorLender
        fields = ["id", "name", "address", "committed", "junior_tokens",
                  "cover_tx_hash", "mint_tx_hash", "created_at"]


class EngineRunSerializer(serializers.ModelSerializer):
    class Meta:
        model = EngineRun
        fields = [
            "id", "label", "onchain_advances", "onchain_principal", "onchain_loans",
            "senior_capital", "junior_capital", "book_size", "leverage", "cover_ratio",
            "gross_income", "mgmt_fee", "expected_loss", "senior_coupon", "junior_residual",
            "senior_apr", "junior_apr", "junior_apy",
            "junior_var95", "junior_cvar95", "junior_wipeout_prob", "senior_impair_prob",
            "carry_positive", "created_at",
        ]
