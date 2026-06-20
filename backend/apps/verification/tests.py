"""
Unit tests for the verification gate.

Pure decision logic against in-memory/stub adapters (no network), plus one DB
test proving the partial unique constraint structurally blocks double-financing.

Coverage (the required matrix):
  • cancelled invoice            → declined
  • in-process cancellation      → declined
  • EFOS-blacklisted issuer      → declined
  • already-financed (registry)  → declined  (double-pledge, fast path)
  • RUG lien hit                 → declined  (double-pledge, external)
  • clean invoice                → approved
  • PPD with no complemento      → approved (open)
  • complemento arrives          → declined (settled)
  • PUE invoice                  → declined (not a deferred receivable)
Plus: idempotent/structural double-finance guard, and post-advance re-poll recourse.
"""
from __future__ import annotations

from decimal import Decimal

from django.test import TestCase

from .adapters import (
    CfdiRef,
    InMemoryRegistryAdapter,
    PaymentMethod,
    StubPaymentAdapter,
    StubRugAdapter,
    StubSatAdapter,
)
from .adapters.registry import DjangoRegistryAdapter
from .models import FinancedInvoice
from .repoll import check_settlement, repoll_invoice
from .verifier import InvoiceInput, register_financing, verify_invoice


def _cfdi(uuid: str = "11111111-1111-1111-1111-111111111111") -> CfdiRef:
    return CfdiRef(
        issuer_rfc="EKU9003173C9",
        recipient_rfc="XAXX010101000",
        total="100000.00",
        uuid=uuid,
        seal_last8="aB3dE9Zq",
    )


def _invoice(uuid: str = "11111111-1111-1111-1111-111111111111",
             method: PaymentMethod = PaymentMethod.PPD) -> InvoiceInput:
    return InvoiceInput(
        cfdi=_cfdi(uuid),
        amount=Decimal("100000.00"),
        currency="MXN",
        declared_payment_method=method,
    )


def _verify(invoice, *, sat=None, rug=None, payment=None, registry=None):
    return verify_invoice(
        invoice,
        sat=sat or StubSatAdapter(),
        rug=rug or StubRugAdapter(),
        payment=payment or StubPaymentAdapter(),
        registry=registry or InMemoryRegistryAdapter(),
    )


class VerifyGateTests(TestCase):
    def test_clean_invoice_approves(self):
        d = _verify(_invoice())
        self.assertTrue(d.approved, d.reasons)
        self.assertEqual(d.signals["sat"]["estado"], "Vigente")
        self.assertEqual(d.signals["payment"]["state"], "open")

    def test_cancelled_invoice_declined(self):
        d = _verify(_invoice(), sat=StubSatAdapter(estado="Cancelado"))
        self.assertFalse(d.approved)
        self.assertTrue(any("CANCELADO" in r for r in d.reasons))

    def test_in_process_cancellation_declined(self):
        # SAT keeps Estado=Vigente while a cancellation request is pending.
        sat = StubSatAdapter(estado="Vigente", estatus_cancelacion="En proceso")
        d = _verify(_invoice(), sat=sat)
        self.assertFalse(d.approved)
        self.assertTrue(any("in process" in r.lower() for r in d.reasons))

    def test_efos_issuer_declined(self):
        d = _verify(_invoice(), sat=StubSatAdapter(efos_flagged=True))
        self.assertFalse(d.approved)
        self.assertTrue(any("EFOS" in r for r in d.reasons))

    def test_not_found_declined(self):
        d = _verify(_invoice(), sat=StubSatAdapter(estado="No Encontrado"))
        self.assertFalse(d.approved)

    def test_sat_unavailable_fails_closed(self):
        d = _verify(_invoice(), sat=StubSatAdapter(estado=""))
        self.assertFalse(d.approved)

    def test_already_financed_internal_declined(self):
        registry = InMemoryRegistryAdapter()
        inv = _invoice()
        created, _, _ = register_financing(inv, lender="LenderA", registry=registry)
        self.assertTrue(created)
        d = _verify(inv, registry=registry)
        self.assertFalse(d.approved)
        self.assertTrue(any("Already financed" in r for r in d.reasons))

    def test_rug_lien_declined(self):
        rug = StubRugAdapter(pledged=True, holder="Banco X", garantia_folio="RUG-2024-99")
        d = _verify(_invoice(), rug=rug)
        self.assertFalse(d.approved)
        self.assertTrue(any("RUG" in r for r in d.reasons))

    def test_ppd_without_complemento_is_open_and_approves(self):
        pay = StubPaymentAdapter(complemento_found=False)
        d = _verify(_invoice(method=PaymentMethod.PPD), payment=pay)
        self.assertTrue(d.approved, d.reasons)
        self.assertEqual(d.signals["payment"]["state"], "open")

    def test_complemento_arrived_settled_declined(self):
        pay = StubPaymentAdapter(
            complemento_found=True,
            paid_amount=Decimal("100000.00"),
            outstanding_balance=Decimal("0.00"),
        )
        d = _verify(_invoice(), payment=pay)
        self.assertFalse(d.approved)
        self.assertTrue(any("settled" in r.lower() for r in d.reasons))

    def test_pue_declined(self):
        d = _verify(_invoice(method=PaymentMethod.PUE))
        self.assertFalse(d.approved)
        self.assertTrue(any("PUE" in r for r in d.reasons))


class DoubleFinanceStructuralTests(TestCase):
    """Exercises the real DB constraint, not just the adapter logic."""

    def test_second_active_financing_is_rejected(self):
        registry = DjangoRegistryAdapter()
        inv = _invoice(uuid="22222222-2222-2222-2222-222222222222")

        created, _, _ = register_financing(inv, lender="LenderA", registry=registry)
        self.assertTrue(created)

        # Second attempt is a structural no-op, not a duplicate row.
        created2, existing, msg = register_financing(inv, lender="LenderB", registry=registry)
        self.assertFalse(created2)
        self.assertIsNotNone(existing)
        self.assertEqual(existing.lender, "LenderA")
        self.assertEqual(
            FinancedInvoice.objects.filter(invoice_uuid=inv.cfdi.uuid).count(), 1
        )

    def test_uuid_refinanceable_after_close(self):
        registry = DjangoRegistryAdapter()
        inv = _invoice(uuid="33333333-3333-3333-3333-333333333333")
        register_financing(inv, lender="LenderA", registry=registry)

        # Once the prior financing closes out, the UUID frees up.
        registry.set_status(inv.cfdi.uuid, "repaid")
        created2, _, _ = register_financing(inv, lender="LenderB", registry=registry)
        self.assertTrue(created2)


class RepollRecourseTests(TestCase):
    def test_post_advance_cancellation_triggers_recourse(self):
        registry = DjangoRegistryAdapter()
        inv = _invoice(uuid="44444444-4444-4444-4444-444444444444")
        register_financing(inv, lender="LenderA", registry=registry)

        result = repoll_invoice(
            inv.cfdi, sat=StubSatAdapter(estado="Cancelado"), registry=registry
        )
        self.assertFalse(result.still_valid)
        self.assertTrue(result.recourse_required)
        self.assertEqual(
            FinancedInvoice.objects.get(invoice_uuid=inv.cfdi.uuid).status, "cancelled"
        )

    def test_repoll_still_vigente_no_recourse(self):
        registry = DjangoRegistryAdapter()
        inv = _invoice(uuid="55555555-5555-5555-5555-555555555555")
        register_financing(inv, lender="LenderA", registry=registry)
        result = repoll_invoice(inv.cfdi, sat=StubSatAdapter(estado="Vigente"), registry=registry)
        self.assertTrue(result.still_valid)
        self.assertFalse(result.recourse_required)

    def test_complemento_settlement_marks_repaid(self):
        from datetime import date

        registry = DjangoRegistryAdapter()
        inv = _invoice(uuid="66666666-6666-6666-6666-666666666666")
        register_financing(inv, lender="LenderA", registry=registry)

        pay = StubPaymentAdapter(
            complemento_found=True,
            paid_amount=Decimal("100000.00"),
            pay_date=date(2026, 6, 1),
            outstanding_balance=Decimal("0.00"),
        )
        result = check_settlement(inv.cfdi, payment=pay, registry=registry)
        self.assertTrue(result.settled)
        self.assertEqual(result.outstanding_balance, Decimal("0.00"))
        self.assertEqual(result.pay_date, "2026-06-01")
        self.assertEqual(
            FinancedInvoice.objects.get(invoice_uuid=inv.cfdi.uuid).status, "repaid"
        )

    def test_no_complemento_leaves_record_active(self):
        registry = DjangoRegistryAdapter()
        inv = _invoice(uuid="77777777-7777-7777-7777-777777777777")
        register_financing(inv, lender="LenderA", registry=registry)
        result = check_settlement(inv.cfdi, payment=StubPaymentAdapter(), registry=registry)
        self.assertFalse(result.settled)
        self.assertEqual(
            FinancedInvoice.objects.get(invoice_uuid=inv.cfdi.uuid).status, "pending"
        )
