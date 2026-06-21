"""
Concurrency-claim guard on finance_invoice / settle_invoice.

These verify the atomic claim that stops two callers (e.g. an agent tick
overlapping a manual click) from both originating/settling the same invoice.
The claim trips BEFORE any XRPL call, so no ledger access is needed.
"""
from decimal import Decimal
from unittest import mock

from django.test import TestCase

from . import financing
from .models import Invoice


def _draft(**over):
    base = dict(
        reference="INV-CONC-1",
        debtor_name="US Buyer",
        creditor_name="MX Exporter",
        creditor_address="rExporterTest000000000000000000000",
        amount=Decimal("100000.00"),
        status=Invoice.Status.DRAFT,
    )
    base.update(over)
    return Invoice.objects.create(**base)


class FinanceClaimTests(TestCase):
    def test_rejects_non_draft_before_any_onchain_call(self):
        inv = _draft(status=Invoice.Status.FINANCED, reference="INV-CONC-FIN")
        with self.assertRaises(financing.FinancingError):
            financing.finance_invoice(inv)

    def test_rejects_when_already_processing(self):
        inv = _draft(is_processing=True, reference="INV-CONC-PROC")
        with self.assertRaises(financing.FinancingError):
            financing.finance_invoice(inv)

    def test_second_concurrent_caller_loses_the_claim(self):
        """First caller claims (we simulate by holding the inner); second is rejected."""
        inv = _draft(reference="INV-CONC-RACE")

        seen = {}

        def _inner(invoice, *, financed_by="manual"):
            # While the first call is "in flight", a second caller must be rejected.
            seen["second_rejected"] = False
            try:
                financing.finance_invoice(inv)
            except financing.FinancingError:
                seen["second_rejected"] = True
            invoice.status = Invoice.Status.FINANCED
            invoice.is_processing = False
            invoice.save()
            return {"ok": True}

        with mock.patch.object(financing, "_finance_invoice_inner", _inner):
            financing.finance_invoice(inv)

        self.assertTrue(seen["second_rejected"])
        inv.refresh_from_db()
        self.assertEqual(inv.status, Invoice.Status.FINANCED)
        self.assertFalse(inv.is_processing)

    def test_claim_released_when_inner_raises(self):
        inv = _draft(reference="INV-CONC-FAIL")

        def _boom(invoice, *, financed_by="manual"):
            raise RuntimeError("xrpl down")

        with mock.patch.object(financing, "_finance_invoice_inner", _boom):
            with self.assertRaises(RuntimeError):
                financing.finance_invoice(inv)

        inv.refresh_from_db()
        # Claim released and still DRAFT → retryable.
        self.assertFalse(inv.is_processing)
        self.assertEqual(inv.status, Invoice.Status.DRAFT)


class SettleClaimTests(TestCase):
    def test_rejects_non_financed(self):
        inv = _draft(status=Invoice.Status.DRAFT, loan_id="loan123", reference="INV-SET-DRAFT")
        with self.assertRaises(financing.FinancingError):
            financing.settle_invoice(inv)

    def test_claim_released_when_inner_raises(self):
        inv = _draft(
            status=Invoice.Status.FINANCED, loan_id="loan123",
            financed_amount=Decimal("95000.00"), reference="INV-SET-FAIL",
        )

        def _boom(invoice):
            raise RuntimeError("xrpl down")

        with mock.patch.object(financing, "_settle_invoice_inner", _boom):
            with self.assertRaises(RuntimeError):
                financing.settle_invoice(inv)

        inv.refresh_from_db()
        self.assertFalse(inv.is_processing)
        self.assertEqual(inv.status, Invoice.Status.FINANCED)
