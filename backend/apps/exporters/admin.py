from django.contrib import admin

from .models import Exporter


@admin.register(Exporter)
class ExporterAdmin(admin.ModelAdmin):
    list_display = ("name", "rfc", "kyc_status", "onboarding_complete", "created_at")
    list_filter = ("kyc_status", "onboarding_complete", "country")
    search_fields = ("name", "rfc", "email", "wallet_address")
    readonly_fields = ("created_at",)
