"""
Platform-key gate on money-movement / KYC / connector endpoints.

Default (no key configured) keeps the demo open; a configured key blocks callers
that don't present a matching X-API-Key, without touching public endpoints.
"""
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.core.permissions import PlatformKeyWhenConfigured


class _Req:
    def __init__(self, key=None):
        self.headers = {"X-API-Key": key} if key else {}


class PlatformKeyUnitTests(TestCase):
    @override_settings(PLATFORM_API_KEY="")
    def test_open_when_unset(self):
        self.assertTrue(PlatformKeyWhenConfigured().has_permission(_Req(), None))

    @override_settings(PLATFORM_API_KEY="s3cret")
    def test_blocks_without_header(self):
        self.assertFalse(PlatformKeyWhenConfigured().has_permission(_Req(), None))

    @override_settings(PLATFORM_API_KEY="s3cret")
    def test_blocks_wrong_header(self):
        self.assertFalse(PlatformKeyWhenConfigured().has_permission(_Req("nope"), None))

    @override_settings(PLATFORM_API_KEY="s3cret")
    def test_allows_correct_header(self):
        self.assertTrue(PlatformKeyWhenConfigured().has_permission(_Req("s3cret"), None))


class GatedEndpointTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    @override_settings(PLATFORM_API_KEY="")
    def test_money_endpoint_open_when_unset(self):
        # Demo default: keyless GET works.
        r = self.client.get("/api/conversions/?creditor=Acme")
        self.assertEqual(r.status_code, 200)

    @override_settings(PLATFORM_API_KEY="s3cret")
    def test_money_endpoint_blocked_without_key(self):
        r = self.client.get("/api/conversions/?creditor=Acme")
        self.assertEqual(r.status_code, 403)

    @override_settings(PLATFORM_API_KEY="s3cret")
    def test_money_endpoint_allowed_with_key(self):
        r = self.client.get("/api/conversions/?creditor=Acme", HTTP_X_API_KEY="s3cret")
        self.assertEqual(r.status_code, 200)

    @override_settings(PLATFORM_API_KEY="s3cret")
    def test_public_endpoint_stays_open_with_key_set(self):
        # Health is NOT gated — confirms we didn't over-restrict public routes.
        r = self.client.get("/api/health/")
        self.assertEqual(r.status_code, 200)
