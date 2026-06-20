"""
Tests for the end-to-end underwriting pipeline (verify → assess → persist).

Proves the master-gate composition: a verification block forces DECLINE even when
the credit model alone would approve, and a clean invoice approves, persists both
audit records, and writes the advance rate onto the invoice.
"""
from __future__ import annotations

import datetime
from decimal import Decimal

from django.test import TestCase

from apps.invoices.models import Invoice
from apps.risk.decisioning import Buyer, Context, Exporter
from apps.risk.models import UnderwritingDecision

from .adapters.scenarios import scenario_adapters
from .models import VerificationRecord
from .pipeline import underwrite_invoice

# Deterministic strong-confirmed-buyer parties so APPROVE cases don't depend on
# the stub connector's per-reference RNG.
HERO = dict(
    buyer=Buyer(name="Acme (US)", credit_score=90, financials_available=True,
                payment_history_dbt=2, confirmed=True),
    exporter=Exporter(name="Thin PyME", tenure_months=6, exports_per_year=8,
                      cfdi_history_depth=12),
    context=Context(insured=True),
)


def _invoice(ref: str, uuid_n: int = 1, amount: str = "100000.00") -> Invoice:
    return Invoice.objects.create(
        reference=ref, debtor_name="Acme Retail Corp (US)",
        creditor_name="Grupo Textil del Norte", amount=Decimal(amount), currency="USD",
        cfdi_uuid=f"{uuid_n}0000000-0000-4000-8000-000000000abc",
        issuer_rfc="EKU9003173C9", receiver_rfc="XAXX010101000",
        due_date=datetime.date.today() + datetime.timedelta(days=60),
        status=Invoice.Status.DRAFT,
    )


class PipelineTests(TestCase):
    def test_clean_invoice_approves_persists_and_sets_advance_rate(self):
        inv = _invoice("UW-T-CLEAN")
        result = underwrite_invoice(inv, adapters=scenario_adapters("clean"), **HERO)

        self.assertEqual(result["decision"], "APPROVE")
        self.assertTrue(result["fundable"])
        self.assertGreater(result["advance_rate"], 0)

        # Both audit records persisted.
        self.assertTrue(VerificationRecord.objects.filter(invoice=inv).exists())
        self.assertTrue(UnderwritingDecision.objects.filter(invoice=inv).exists())

        # Advance rate written onto the invoice for the XRPL finance flow.
        inv.refresh_from_db()
        self.assertGreater(float(inv.advance_rate), 0)
        self.assertEqual(float(inv.advance_rate), round(result["advance_rate"], 4))

    def test_efos_blocks_at_gate_despite_credit(self):
        inv = _invoice("UW-T-EFOS", uuid_n=2)
        result = underwrite_invoice(inv, adapters=scenario_adapters("efos"))
        self.assertEqual(result["decision"], "DECLINE")
        self.assertFalse(result["fundable"])
        self.assertEqual(result["advance_rate"], 0.0)
        self.assertIn("verification", result["reasons"][0].lower())
        inv.refresh_from_db()
        self.assertEqual(inv.status, Invoice.Status.DRAFT)  # advance rate NOT written

    def test_rug_pledge_blocks(self):
        inv = _invoice("UW-T-RUG", uuid_n=3)
        result = underwrite_invoice(inv, adapters=scenario_adapters("rug_pledge"))
        self.assertEqual(result["decision"], "DECLINE")
        self.assertFalse(result["fundable"])

    def test_cancelled_blocks(self):
        inv = _invoice("UW-T-CANCEL", uuid_n=4)
        result = underwrite_invoice(inv, adapters=scenario_adapters("cancelled"))
        self.assertEqual(result["decision"], "DECLINE")

    def test_settled_blocks(self):
        inv = _invoice("UW-T-SETTLED", uuid_n=5)
        result = underwrite_invoice(inv, adapters=scenario_adapters("settled"))
        self.assertEqual(result["decision"], "DECLINE")

    def test_get_endpoint_read_through(self):
        inv = _invoice("UW-T-HTTP", uuid_n=6)
        underwrite_invoice(inv, adapters=scenario_adapters("clean"), **HERO)
        resp = self.client.get(f"/api/underwrite/invoices/{inv.id}/")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["decision"], "APPROVE")
        self.assertIn("verification", body)

    def test_post_endpoint_runs_pipeline(self):
        inv = _invoice("UW-T-POST", uuid_n=7)
        resp = self.client.post(f"/api/underwrite/invoices/{inv.id}/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn("decision", resp.json())
