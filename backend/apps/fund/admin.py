from django.contrib import admin

from .models import EngineRun, JuniorLender, StructuredPool


@admin.register(StructuredPool)
class StructuredPoolAdmin(admin.ModelAdmin):
    list_display = ("name", "target_leverage", "senior_coupon_apr", "gross_spread_apr", "advance_rate", "created_at")


@admin.register(JuniorLender)
class JuniorLenderAdmin(admin.ModelAdmin):
    list_display = ("name", "address", "committed", "junior_tokens", "created_at")


@admin.register(EngineRun)
class EngineRunAdmin(admin.ModelAdmin):
    list_display = ("label", "onchain_advances", "book_size", "leverage", "junior_apr", "junior_cvar95", "created_at")
