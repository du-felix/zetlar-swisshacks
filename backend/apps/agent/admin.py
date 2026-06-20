from django.contrib import admin

from .models import AgentDecision, AgentPolicy


@admin.register(AgentPolicy)
class AgentPolicyAdmin(admin.ModelAdmin):
    list_display = ("enabled", "min_score", "max_advance_per_cycle", "pool_cost_apr", "updated_at")


@admin.register(AgentDecision)
class AgentDecisionAdmin(admin.ModelAdmin):
    list_display = ("created_at", "action", "rule", "invoice_reference", "amount", "tx_hash")
    list_filter = ("action", "rule", "trigger")
    search_fields = ("invoice_reference", "rationale", "tx_hash")
    readonly_fields = [f.name for f in AgentDecision._meta.fields]
