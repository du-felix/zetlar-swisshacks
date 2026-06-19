from django.contrib import admin

from .models import OnChainPayment, XrplWallet


@admin.register(XrplWallet)
class XrplWalletAdmin(admin.ModelAdmin):
    list_display = ("label", "address", "network", "is_custodial", "created_at")
    search_fields = ("label", "address")
    # Never surface the seed in the admin list view.
    exclude = ("seed",)


@admin.register(OnChainPayment)
class OnChainPaymentAdmin(admin.ModelAdmin):
    list_display = ("tx_hash", "sender", "destination", "amount", "currency", "status", "created_at")
    search_fields = ("tx_hash", "sender", "destination")
    list_filter = ("status", "currency")
