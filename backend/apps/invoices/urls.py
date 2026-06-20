from django.urls import path
from rest_framework.routers import DefaultRouter

from .banking_views import balance, conversions, payouts
from .confirm_views import confirm_detail, confirm_sign
from .kyc_views import kyc_document_detail, kyc_documents
from .views import InvoiceViewSet

router = DefaultRouter()
router.register("invoices", InvoiceViewSet, basename="invoice")

urlpatterns = [
    path("confirm/<str:token>/", confirm_detail),
    path("confirm/<str:token>/sign/", confirm_sign),
    path("kyc/<str:subject>/documents/", kyc_documents),
    path("kyc/<str:subject>/documents/<int:pk>/", kyc_document_detail),
    path("balance/", balance),
    path("payouts/", payouts),
    path("conversions/", conversions),
    *router.urls,
]
