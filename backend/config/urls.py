"""Root URL configuration. All API routes live under /api/."""
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("apps.core.urls")),
    path("api/xrpl/", include("apps.xrpl_gateway.urls")),
    path("api/", include("apps.invoices.urls")),
    path("api/risk/", include("apps.risk.urls")),
    path("api/agent/", include("apps.agent.urls")),
    path("api/underwrite/", include("apps.verification.urls")),
    path("api/integrations/", include("apps.integrations.urls")),
    path("api/", include("apps.fund.urls")),
]
