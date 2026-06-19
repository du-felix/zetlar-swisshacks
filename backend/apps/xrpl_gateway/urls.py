from django.urls import path

from . import views

urlpatterns = [
    path("status/", views.server_status, name="xrpl-status"),
    path("wallets/", views.wallets, name="xrpl-wallets"),
    path("accounts/<str:address>/", views.account_balance, name="xrpl-account-balance"),
    path("payments/", views.send_payment, name="xrpl-send-payment"),
]
