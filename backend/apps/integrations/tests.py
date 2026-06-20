"""
Tests for the Integration Marketplace.

These exercise the connector contract + the canonical mapping with NO network and
NO partner credentials — the framework's whole point is that a connector is a
pure mapper behind a stable interface.
"""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from django.test import TestCase

from apps.integrations import registry
from apps.integrations.base import Connector, ConnectorConfig
from apps.integrations.canonical import CanonicalInvoice, CfdiType, DataQuality
from apps.integrations.connectors.facturama import FacturamaConnector
from apps.verification.adapters import CfdiRef, PaymentMethod


def _stub_conn() -> FacturamaConnector:
    return FacturamaConnector(ConnectorConfig(tenant_id="t1", live=False))


class CanonicalModelTests(TestCase):
    def test_to_cfdi_ref_roundtrips_fiscal_fingerprint(self):
        conn = _stub_conn()
        inv = conn.pull_invoices(limit=1)[0]
        ref = inv.to_cfdi_ref()
        self.assertIsInstance(ref, CfdiRef)
        self.assertEqual(ref.uuid, inv.uuid)
        self.assertEqual(ref.issuer_rfc, inv.issuer.rfc)
        self.assertEqual(ref.total, str(inv.total))

    def test_ppd_export_invoice_is_financeable(self):
        inv = _stub_conn().pull_invoices(limit=1)[0]
        self.assertEqual(inv.payment_method, PaymentMethod.PPD)
        self.assertEqual(inv.cfdi_type, CfdiType.INGRESO)
        self.assertTrue(inv.is_export_invoice)
        self.assertTrue(inv.looks_financeable)
        self.assertEqual(inv.data_quality, DataQuality.CFDI_AT_SOURCE)

    def test_pue_invoice_is_not_financeable(self):
        # fact_0003 is PUE → paid in one exhibition → not a deferred receivable.
        pue = [i for i in _stub_conn().pull_invoices() if i.payment_method == PaymentMethod.PUE]
        self.assertTrue(pue)
        self.assertFalse(pue[0].looks_financeable)


class ConnectorContractTests(TestCase):
    def test_facturama_is_registered_with_factory(self):
        self.assertIn("facturama", registry.live_keys())
        conn = registry.build("facturama", ConnectorConfig(tenant_id="t1", live=False))
        self.assertIsInstance(conn, Connector)

    def test_registry_view_marks_api_verification_honestly(self):
        view = {r["key"]: r for r in registry.registry_view()}
        self.assertTrue(view["facturama"]["api_verified"])
        # CONTPAQi has no confirmed public cloud API → must be flagged unverified.
        self.assertFalse(view["contpaqi"]["api_verified"])

    def test_stub_authenticate_does_not_touch_network(self):
        self.assertTrue(_stub_conn().authenticate())

    def test_webhook_maps_one_cfdi(self):
        conn = _stub_conn()
        sample = conn.pull_invoices(limit=1)[0].raw
        out = conn.handle_webhook(sample)
        self.assertEqual(len(out), 1)
        self.assertIsInstance(out[0], CanonicalInvoice)


class PipelineTests(TestCase):
    def test_ingest_creates_invoice_and_is_idempotent(self):
        from apps.invoices.models import Invoice
        from apps.integrations.pipeline import ingest_invoice

        inv = _stub_conn().pull_invoices(limit=1)[0]
        ev1 = ingest_invoice(inv, run_verification=False)
        self.assertIsNotNone(ev1.invoice_id)
        self.assertEqual(Invoice.objects.filter(cfdi_uuid=inv.uuid).count(), 1)

        # Re-pull → update, never duplicate (cheap double-finance guard).
        ev2 = ingest_invoice(inv, run_verification=False)
        self.assertEqual(ev1.invoice_id, ev2.invoice_id)
        self.assertEqual(Invoice.objects.filter(cfdi_uuid=inv.uuid).count(), 1)
