from django.contrib import admin

from .models import RiskAssessment, UnderwritingDecision


@admin.register(RiskAssessment)
class RiskAssessmentAdmin(admin.ModelAdmin):
    list_display = ("invoice", "decision", "band", "score",
                    "recommended_advance_rate", "updated_at")
    list_filter = ("decision", "band")
    search_fields = ("invoice__reference", "invoice__debtor_name", "invoice__creditor_name")
    readonly_fields = ("created_at", "updated_at")


@admin.register(UnderwritingDecision)
class UnderwritingDecisionAdmin(admin.ModelAdmin):
    list_display = ("invoice", "decision", "verification_approved", "score",
                    "advance_rate", "limit", "requires_insurance", "updated_at")
    list_filter = ("decision", "verification_approved", "requires_insurance")
    search_fields = ("invoice__reference",)
    readonly_fields = ("created_at", "updated_at")
