from django.urls import path

from . import views

urlpatterns = [
    path("status/", views.server_status, name="xrpl-status"),
    path("wallets/", views.wallets, name="xrpl-wallets"),
    path("accounts/<str:address>/", views.account_balance, name="xrpl-account-balance"),
    path("credentials/<str:address>/", views.credential_status, name="xrpl-credential-status"),
    path("credentials/<str:address>/issue/", views.issue_credential_view, name="xrpl-credential-issue"),
    path("payments/", views.send_payment, name="xrpl-send-payment"),
    # Non-custodial wallet sign-in (Xaman / XUMM): address proof only, no signing of value
    path("wallet/connect/", views.wallet_connect, name="xrpl-wallet-connect"),
    path("wallet/connect/<str:payload_uuid>/", views.wallet_connect_status, name="xrpl-wallet-connect-status"),
    # DeFi: lender pool (XLS-65 vault) + lending broker (XLS-66) + FX (AMM)
    path("pool/", views.pool_status, name="xrpl-pool-status"),
    path("pool/deposit/", views.lender_deposit, name="xrpl-pool-deposit"),
    path("fx/", views.fx_quote, name="xrpl-fx-quote"),
]
