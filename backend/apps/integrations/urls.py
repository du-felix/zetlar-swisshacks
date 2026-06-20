from django.urls import path

from . import views

urlpatterns = [
    path("connectors/", views.connectors, name="integrations-connectors"),
    path("<str:key>/pull/", views.pull, name="integrations-pull"),
    path("<str:key>/webhook/", views.webhook, name="integrations-webhook"),
]
