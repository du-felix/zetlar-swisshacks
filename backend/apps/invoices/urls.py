from django.urls import path
from rest_framework.routers import DefaultRouter

from .confirm_views import confirm_detail, confirm_sign
from .views import InvoiceViewSet

router = DefaultRouter()
router.register("invoices", InvoiceViewSet, basename="invoice")

urlpatterns = [
    path("confirm/<str:token>/", confirm_detail),
    path("confirm/<str:token>/sign/", confirm_sign),
    *router.urls,
]
