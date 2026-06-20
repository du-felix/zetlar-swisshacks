from django.urls import path

from .views import UnderwriteView

urlpatterns = [
    path("invoices/<int:invoice_id>/", UnderwriteView.as_view(), name="underwrite-invoice"),
]
