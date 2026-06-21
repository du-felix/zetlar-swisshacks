"""
Replay guard for the money-moving POST endpoints (/payments/, /pool/deposit/).

Exercises the _idempotent_* helpers directly with a stub request — no XRPL.
"""
from rest_framework import status
from rest_framework.response import Response
from django.test import TestCase

from . import views
from .models import IdempotencyKey


class _Req:
    def __init__(self, key=None):
        self.headers = {"Idempotency-Key": key} if key else {}
        self.data = {}


class IdempotencyTests(TestCase):
    def test_no_key_is_a_passthrough(self):
        key, cached = views._idempotent_begin(_Req(), "payments")
        self.assertIsNone(key)
        self.assertIsNone(cached)
        self.assertEqual(IdempotencyKey.objects.count(), 0)

    def test_fresh_key_claims_then_replays_stored_response(self):
        # First request: fresh key, no cached response, row claimed (pending).
        key, cached = views._idempotent_begin(_Req("abc"), "payments")
        self.assertEqual(key, "abc")
        self.assertIsNone(cached)
        rec = IdempotencyKey.objects.get(scope="payments", key="abc")
        self.assertFalse(rec.completed)

        # Store the result.
        resp = Response({"tx_hash": "DEADBEEF"}, status=status.HTTP_201_CREATED)
        views._idempotent_finish("payments", key, resp)
        rec.refresh_from_db()
        self.assertTrue(rec.completed)

        # A retry with the same key replays the stored response — no second submit.
        key2, cached2 = views._idempotent_begin(_Req("abc"), "payments")
        self.assertEqual(key2, "abc")
        self.assertIsNotNone(cached2)
        self.assertEqual(cached2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(cached2.data, {"tx_hash": "DEADBEEF"})

    def test_in_flight_key_returns_409(self):
        views._idempotent_begin(_Req("k1"), "payments")  # claim, not finished
        _, cached = views._idempotent_begin(_Req("k1"), "payments")
        self.assertIsNotNone(cached)
        self.assertEqual(cached.status_code, status.HTTP_409_CONFLICT)

    def test_release_allows_retry_after_failure(self):
        key, _ = views._idempotent_begin(_Req("k2"), "pool_deposit")
        views._idempotent_release("pool_deposit", key)
        self.assertEqual(IdempotencyKey.objects.filter(key="k2").count(), 0)
        # Same key can now claim again (the failed attempt didn't lock it forever).
        _, cached = views._idempotent_begin(_Req("k2"), "pool_deposit")
        self.assertIsNone(cached)

    def test_scope_isolates_keys(self):
        views._idempotent_begin(_Req("same"), "payments")
        _, cached = views._idempotent_begin(_Req("same"), "pool_deposit")
        self.assertIsNone(cached)  # different scope → independent claim
