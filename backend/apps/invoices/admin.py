from django.contrib import admin

from .models import Invoice


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ("reference", "creditor_name", "debtor_name", "amount", "currency", "status", "due_date")
    list_filter = ("status", "currency")
    search_fields = ("reference", "creditor_name", "debtor_name")
