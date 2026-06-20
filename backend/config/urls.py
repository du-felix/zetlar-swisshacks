"""Root URL configuration. All API routes live under /api/."""
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("apps.core.urls")),
    path("api/xrpl/", include("apps.xrpl_gateway.urls")),
    path("api/", include("apps.exporters.urls")),
    path("api/", include("apps.invoices.urls")),
    path("api/risk/", include("apps.risk.urls")),
    path("api/", include("apps.fund.urls")),
]
