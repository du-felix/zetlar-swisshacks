from django.contrib import admin

from .models import FinancedInvoice, VerificationRecord


@admin.register(FinancedInvoice)
class FinancedInvoiceAdmin(admin.ModelAdmin):
    list_display = ("invoice_uuid", "status", "issuer_rfc", "recipient_rfc",
                    "amount", "currency", "lender", "updated_at")
    list_filter = ("status", "currency", "lender")
    search_fields = ("invoice_uuid", "issuer_rfc", "recipient_rfc", "lender", "rug_aviso_ref")
    readonly_fields = ("created_at", "updated_at", "financed_at", "closed_at")


@admin.register(VerificationRecord)
class VerificationRecordAdmin(admin.ModelAdmin):
    list_display = ("invoice", "approved", "sat_estado", "rug_pledged",
                    "payment_state", "updated_at")
    list_filter = ("approved", "sat_estado", "rug_pledged")
    search_fields = ("invoice__reference",)
    readonly_fields = ("created_at", "updated_at")
