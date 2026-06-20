"""
Unit tests for the buyer-anchored decisioning model + unit economics.

Pure logic, no DB, deterministic. Covers the 5 archetypes plus the levers that
make the thesis work (buyer-anchoring, insurance effect, concentration limits).
"""
from __future__ import annotations

from decimal import Decimal

from django.test import SimpleTestCase

from .decisioning import (
    Buyer,
    Context,
    Exporter,
    InvoiceForAssessment,
    assess_invoice,
)
from . import economics


def _strong_buyer(confirmed=True):
    return Buyer(name="Acme (US)", credit_score=90, financials_available=True,
                 payment_history_dbt=2, confirmed=confirmed)


def _thin_exporter():
    return Exporter(name="Nueva PyME", tenure_months=5, exports_per_year=6, cfdi_history_depth=8)


class OnChainTrackRecordTests(SimpleTestCase):
    """The exporter's on-chain history must reprice the buyer-anchored advance."""

    def _assess(self, **track):
        buyer = Buyer(name="Walmart", credit_score=82, financials_available=True,
                      payment_history_dbt=3, confirmed=True)
        exporter = Exporter(name="Aguacates", tenure_months=24, exports_per_year=12,
                            cfdi_history_depth=50, **track)
        return assess_invoice(InvoiceForAssessment(amount=Decimal("50000")), buyer, exporter, Context())

    def test_prior_default_lowers_advance_and_thins_spread(self):
        clean = self._assess()
        defaulter = self._assess(prior_deals=2, prior_repaid=1, prior_defaults=1, defaulted_amount=42000.0)
        self.assertLess(defaulter.advance_rate, clean.advance_rate)
        self.assertGreater(defaulter.expected_loss, clean.expected_loss)
        self.assertLess(defaulter.priced_spread, clean.priced_spread)
        self.assertEqual(defaulter.breakdown["track_record"]["prior_defaults"], 1)
        self.assertTrue(any("prior default" in r.lower() for r in defaulter.reasons))

    def test_more_defaults_price_progressively_worse(self):
        one = self._assess(prior_deals=2, prior_repaid=1, prior_defaults=1, defaulted_amount=42000.0)
        two = self._assess(prior_deals=3, prior_repaid=1, prior_defaults=2, defaulted_amount=90000.0)
        self.assertLess(two.advance_rate, one.advance_rate)
        self.assertGreater(two.expected_loss, one.expected_loss)

    def test_proven_repayer_is_rewarded_over_first_timer(self):
        first = self._assess()
        proven = self._assess(prior_deals=4, prior_repaid=4)
        self.assertGreater(proven.advance_rate, first.advance_rate)

    def test_no_history_is_neutral(self):
        # A first-time borrower must not be penalised for lacking on-chain history.
        r = self._assess()
        self.assertEqual(r.breakdown["track_record"]["advance_adjustment"], 0.0)
        self.assertEqual(r.breakdown["track_record"]["prior_defaults"], 0)


class ArchetypeTests(SimpleTestCase):
    def test_a_thin_exporter_strong_confirmed_buyer_insured_approves_high(self):
        r = assess_invoice(
            InvoiceForAssessment(amount=Decimal("15000")),
            _strong_buyer(), _thin_exporter(), Context(insured=True),
        )
        self.assertEqual(r.decision, "APPROVE")
        self.assertGreaterEqual(r.advance_rate, 0.90)
        self.assertTrue(any("Buyer-anchored" in x for x in r.reasons))

    def test_b_unconfirmed_invoice_holds(self):
        r = assess_invoice(
            InvoiceForAssessment(amount=Decimal("40000")),
            Buyer(name="Buyer", credit_score=78, financials_available=True, confirmed=False),
            Exporter(name="Veteran", tenure_months=60, exports_per_year=40, cfdi_history_depth=300),
            Context(),
        )
        self.assertEqual(r.decision, "REVIEW")
        self.assertTrue(any("UNCONFIRMED" in x for x in r.reasons))

    def test_c_rug_pledge_hard_declines(self):
        r = assess_invoice(
            InvoiceForAssessment(amount=Decimal("22000"), rug_unpledged=False),
            _strong_buyer(), _thin_exporter(), Context(insured=True),
        )
        self.assertEqual(r.decision, "DECLINE")
        self.assertEqual(r.advance_rate, 0.0)
        self.assertTrue(any("Hard gate" in x for x in r.reasons))

    def test_c2_sat_not_vigente_hard_declines(self):
        r = assess_invoice(
            InvoiceForAssessment(amount=Decimal("22000"), sat_vigente=False),
            _strong_buyer(), _thin_exporter(), Context(insured=True),
        )
        self.assertEqual(r.decision, "DECLINE")

    def test_d_buyer_concentration_breach_throttles_limit(self):
        r = assess_invoice(
            InvoiceForAssessment(amount=Decimal("30000")),
            _strong_buyer(), _thin_exporter(),
            Context(insured=True, buyer_exposure_pct=0.20),  # at the cap
        )
        self.assertEqual(r.limit, 0.0)
        self.assertTrue(any("oncentration" in x for x in r.reasons))
        self.assertNotEqual(r.decision, "APPROVE")  # can't fund with no headroom

    def test_e_post_advance_cancellation_reassesses_decline(self):
        before = assess_invoice(
            InvoiceForAssessment(amount=Decimal("18000")),
            _strong_buyer(), _thin_exporter(), Context(insured=True),
        )
        after = assess_invoice(
            InvoiceForAssessment(amount=Decimal("18000"), sat_vigente=False),
            _strong_buyer(), _thin_exporter(), Context(insured=True),
        )
        self.assertEqual(before.decision, "APPROVE")
        self.assertEqual(after.decision, "DECLINE")


class LeverTests(SimpleTestCase):
    def test_buyer_anchoring_thin_exporter_does_not_sink_strong_buyer(self):
        # Same strong confirmed buyer; thinnest possible exporter still approves.
        r = assess_invoice(
            InvoiceForAssessment(amount=Decimal("10000")),
            _strong_buyer(),
            Exporter(name="Brand new", tenure_months=0, exports_per_year=0, cfdi_history_depth=0),
            Context(insured=True),
        )
        self.assertEqual(r.decision, "APPROVE")

    def test_insurance_lowers_expected_loss_and_lifts_advance(self):
        weak_invoice = InvoiceForAssessment(amount=Decimal("20000"))
        midbuyer = Buyer(name="Mid", credit_score=68, financials_available=True,
                         payment_history_dbt=8, confirmed=True)
        exp = _thin_exporter()
        uninsured = assess_invoice(weak_invoice, midbuyer, exp, Context(insured=False, insurance_available=False))
        insured = assess_invoice(weak_invoice, midbuyer, exp, Context(insured=True))
        self.assertLess(insured.expected_loss, uninsured.expected_loss)
        self.assertGreaterEqual(insured.advance_rate, uninsured.advance_rate)

    def test_requires_insurance_flag_for_weaker_buyer(self):
        r = assess_invoice(
            InvoiceForAssessment(amount=Decimal("20000")),
            Buyer(name="Weakish", credit_score=60, financials_available=True,
                  payment_history_dbt=10, confirmed=True),
            _thin_exporter(), Context(insurance_available=True, insured=False),
        )
        self.assertTrue(r.requires_insurance)

    def test_economics_small_ticket_is_profitable(self):
        cmp = economics.compare_insurance(
            face_value=15000, advance_rate_uninsured=0.85, advance_rate_insured=0.90, pd=0.03,
        )
        self.assertGreater(cmp["insured"]["economics"]["net_profit"], 0)
        self.assertGreater(cmp["uninsured"]["economics"]["net_profit"], 0)
        # Insurance reduces EL by ~the coverage fraction.
        self.assertLess(
            cmp["insured"]["expected_loss"]["expected_loss"],
            cmp["uninsured"]["expected_loss"]["expected_loss"],
        )

    def test_insurance_reduces_lgd_by_coverage(self):
        el = economics.expected_loss(face_value=10000, advance_rate=0.9, pd=0.05, insured=True,
                                     lgd_base=0.55, insurance_coverage=0.9)
        self.assertAlmostEqual(el.lgd, 0.55 * 0.1, places=6)
