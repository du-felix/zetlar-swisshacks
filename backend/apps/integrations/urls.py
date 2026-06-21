from django.urls import path

from . import views

urlpatterns = [
    path("connectors/", views.connectors, name="integrations-connectors"),
    # client onboarding hub
    path("connections/", views.connections_list, name="integrations-connections"),
    path("connections/connect/", views.connect, name="integrations-connect"),
    path("connections/disconnect/", views.disconnect, name="integrations-disconnect"),
    path("belvo/widget-token/", views.belvo_widget_token, name="integrations-belvo-token"),
    path("belvo/accounts/", views.belvo_accounts, name="integrations-belvo-accounts"),
    path("belvo/import/", views.belvo_import, name="integrations-belvo-import"),
    # connector ops (catch-all — keep last)
    path("<str:key>/pull/", views.pull, name="integrations-pull"),
    path("<str:key>/webhook/", views.webhook, name="integrations-webhook"),
]
