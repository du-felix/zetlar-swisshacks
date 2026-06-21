"""Shared API permissions."""
import secrets

from django.conf import settings
from rest_framework.permissions import BasePermission


class PlatformKeyWhenConfigured(BasePermission):
    """
    Shared-secret gate for platform/tenant money-movement, KYC and connector
    endpoints.

    The whole API ships with DRF's AllowAny default (a hackathon convenience), so
    these write endpoints derive *whose* data to touch from caller-supplied
    identifiers — meaning any anonymous internet caller could move money, mass-
    create invoices, or delete KYC. This permission closes that hole **when a key
    is configured**:

      * ``settings.PLATFORM_API_KEY`` unset (dev/demo) → no-op, the keyless
        frontend keeps working unchanged.
      * set (prod) → the request must carry a matching ``X-API-Key`` header, so
        only the platform's own frontend (which sends it) can reach the endpoint.

    This authenticates the caller as the platform app; per-tenant authorization
    (which tenant may touch which row) is a separate, deeper control.
    """

    message = "Missing or invalid X-API-Key for a protected endpoint."

    def has_permission(self, request, view) -> bool:
        configured = (getattr(settings, "PLATFORM_API_KEY", "") or "").strip()
        if not configured:
            return True
        provided = request.headers.get("X-API-Key", "")
        return bool(provided) and secrets.compare_digest(provided, configured)
