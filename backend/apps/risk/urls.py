from django.urls import path

from .views import (
    AssessmentListView,
    AssessView,
    ExporterHistoryView,
    ImportCfdiView,
    InvoiceRiskView,
    RefreshCreditView,
)

urlpatterns = [
    path("assessments/", AssessmentListView.as_view()),
    path("invoices/<int:invoice_id>/", InvoiceRiskView.as_view()),
    path("invoices/<int:invoice_id>/assess/", AssessView.as_view()),
    path("invoices/<int:invoice_id>/import-cfdi/", ImportCfdiView.as_view()),
    path("invoices/<int:invoice_id>/refresh-credit/", RefreshCreditView.as_view()),
    path("exporters/<str:address>/history/", ExporterHistoryView.as_view()),
]
