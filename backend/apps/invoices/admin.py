from django.contrib import admin

from .models import ConfirmationEmail, Invoice


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ("reference", "creditor_name", "debtor_name", "amount", "currency", "status", "due_date")
    list_filter = ("status", "currency")
    search_fields = ("reference", "creditor_name", "debtor_name")


@admin.register(ConfirmationEmail)
class ConfirmationEmailAdmin(admin.ModelAdmin):
    list_display = ("sent_at", "role", "to_name", "to_email", "subject")
    list_filter = ("role",)
    search_fields = ("to_name", "to_email", "subject")
    readonly_fields = ("sent_at",)
