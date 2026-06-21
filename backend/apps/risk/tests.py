"""Unit tests for the scorecard. Pure logic → fast, no DB, deterministic."""
from decimal import Decimal
from unittest import mock

from django.test import TestCase

from . import connectors, sat_cfdi
from .scoring import (
    APPROVE_THRESHOLD,
    REVIEW_THRESHOLD,
    RiskInputs,
    WEIGHTS,
    score_invoice,
)

VIGENTE_XML = (
    '<s:Envelope><s:Body><ConsultaResponse><ConsultaResult>'
    "<a:CodigoEstatus>S - Comprobante obtenido satisfactoriamente.</a:CodigoEstatus>"
    "<a:EsCancelable>Cancelable sin aceptación</a:EsCancelable>"
    "<a:Estado>Vigente</a:Estado>"
    "<a:EstatusCancelacion/>"
    "<a:ValidacionEFOS>200</a:ValidacionEFOS>"
    "</ConsultaResult></ConsultaResponse></s:Body></s:Envelope>"
)
CANCELADO_XML = VIGENTE_XML.replace("Vigente", "Cancelado")


def strong() -> RiskInputs:
    return RiskInputs(
        buyer_credit_score=92, buyer_days_beyond_terms=1,
        seller_dilution_rate=0.01, seller_tenure_months=48, invoice_authenticity=1.0,
        buyer_confirmed=True, term_days=45,
        buyer_concentration_pct=0.05, seller_concentration_pct=0.05,
        sector_risk=0.1, tariff_exposure=0.1, fx_volatility=0.1,
    )


def weak() -> RiskInputs:
    return RiskInputs(
        buyer_credit_score=40, buyer_days_beyond_terms=25,
        seller_dilution_rate=0.18, seller_tenure_months=4, invoice_authenticity=0.7,
        buyer_confirmed=False, term_days=120,
        buyer_concentration_pct=0.45, seller_concentration_pct=0.4,
        sector_risk=0.6, tariff_exposure=0.7, fx_volatility=0.6,
    )


class ScorecardTests(TestCase):
    def test_weights_sum_to_one(self):
        self.assertAlmostEqual(sum(WEIGHTS.values()), 1.0, places=6)

    def test_strong_profile_is_approved(self):
        r = score_invoice(strong())
        self.assertEqual(r.decision, "APPROVE")
        self.assertGreaterEqual(r.score, APPROVE_THRESHOLD)
        self.assertGreater(r.recommended_advance_rate, Decimal("0.9"))
        self.assertLessEqual(r.recommended_advance_rate, Decimal("0.975"))

    def test_weak_profile_is_declined_with_zero_advance(self):
        r = score_invoice(weak())
        self.assertEqual(r.decision, "DECLINE")
        self.assertLess(r.score, REVIEW_THRESHOLD)
        self.assertEqual(r.recommended_advance_rate, Decimal("0"))

    def test_hard_gate_vetoes_a_strong_profile(self):
        i = strong()
        i.sanctions_clear = False
        r = score_invoice(i)
        self.assertEqual(r.decision, "DECLINE")
        self.assertEqual(r.recommended_advance_rate, Decimal("0"))
        self.assertTrue(any("Sanctions" in reason for reason in r.reasons))

    def test_cfdi_gate_vetoes(self):
        i = strong()
        i.cfdi_valid = False
        self.assertEqual(score_invoice(i).decision, "DECLINE")

    def test_scoring_is_deterministic(self):
        a, b = score_invoice(strong()), score_invoice(strong())
        self.assertEqual(a.score, b.score)
        self.assertEqual(a.recommended_advance_rate, b.recommended_advance_rate)

    def test_breakdown_contributions_reconstruct_score(self):
        r = score_invoice(strong())
        total = sum(f.contribution for f in r.factors)
        self.assertAlmostEqual(total, r.score, places=6)

    def test_score_bounded_0_100(self):
        for inputs in (strong(), weak(), RiskInputs()):
            r = score_invoice(inputs)
            self.assertGreaterEqual(r.score, 0.0)
            self.assertLessEqual(r.score, 100.0)

    def test_default_invoice_is_financeable(self):
        # Neutral defaults should not auto-decline a blank invoice.
        self.assertNotEqual(score_invoice(RiskInputs()).decision, "DECLINE")


class TrackRecordTests(TestCase):
    """The on-chain credit history must move the price the way underwriting expects."""

    def test_prior_default_prices_worse_than_first_timer(self):
        base = dict(buyer_credit_score=78, buyer_days_beyond_terms=4, term_days=60)
        first = score_invoice(RiskInputs(**base))
        defaulter = score_invoice(RiskInputs(
            **base, platform_prior_deals=2, platform_prior_repaid=1, platform_prior_defaults=1,
            platform_defaulted_amount=42000.0,
        ))
        self.assertLess(defaulter.score, first.score)
        self.assertLess(defaulter.recommended_advance_rate, first.recommended_advance_rate)
        # Worse rate == higher implied cost of the advance.
        self.assertGreater(defaulter.implied_apr, first.implied_apr)
        self.assertTrue(any("prior default" in r.lower() for r in defaulter.reasons))

    def test_proven_repayer_prices_better_than_first_timer(self):
        base = dict(buyer_credit_score=78, buyer_days_beyond_terms=4, term_days=60)
        first = score_invoice(RiskInputs(**base))
        proven = score_invoice(RiskInputs(**base, platform_prior_deals=4, platform_prior_repaid=4))
        self.assertGreater(proven.score, first.score)
        self.assertGreaterEqual(proven.recommended_advance_rate, first.recommended_advance_rate)

    def test_history_connector_aggregates_ledger_events(self):
        events = [
            {"payload": {"event": "FINANCED", "amount": "100"}},
            {"payload": {"event": "REPAID", "amount": "102"}},
            {"payload": {"event": "FINANCED", "amount": "200"}},
            {"payload": {"event": "DEFAULTED", "amount": "200"}},
        ]
        with mock.patch("apps.xrpl_gateway.services.read_credit_history", return_value=events):
            out = connectors.fetch_platform_history(creditor_address="rExporter", creditor_name="C")
        self.assertEqual(out["platform_prior_deals"], 2)
        self.assertEqual(out["platform_prior_repaid"], 1)
        self.assertEqual(out["platform_prior_defaults"], 1)
        self.assertEqual(out["platform_defaulted_amount"], 200.0)
        self.assertEqual(out["_source"], "live")

    def test_history_connector_handles_no_address(self):
        out = connectors.fetch_platform_history(creditor_address="", creditor_name="C")
        self.assertEqual(out["platform_prior_defaults"], 0)
        self.assertEqual(out["_source"], "none")


class CreditCryptoTests(TestCase):
    """The on-chain payload must be confidential (only our key) and tamper-evident."""

    def test_encrypt_decrypt_roundtrip(self):
        from apps.xrpl_gateway import crypto
        payload = {"event": "DEFAULTED", "amount": "60000", "ref": "INV-9"}
        self.assertEqual(crypto.decrypt(crypto.encrypt(payload)), payload)

    def test_tampered_ciphertext_is_rejected(self):
        from apps.xrpl_gateway import crypto
        token = crypto.encrypt({"x": 1})
        tampered = token[:-2] + ("AA" if token[-2:] != "AA" else "BB")
        with self.assertRaises(crypto.DecryptionError):
            crypto.decrypt(tampered)

    def test_wrong_key_cannot_decrypt(self):
        from django.test import override_settings
        from apps.xrpl_gateway import crypto
        token = crypto.encrypt({"secret": "value"})
        with override_settings(PLATFORM_DATA_KEY="a-different-key"):
            with self.assertRaises(crypto.DecryptionError):
                crypto.decrypt(token)

    def test_content_hash_is_stable_and_order_independent(self):
        from apps.xrpl_gateway import crypto
        self.assertEqual(
            crypto.content_hash({"a": 1, "b": 2}),
            crypto.content_hash({"b": 2, "a": 1}),
        )


class SatCfdiTests(TestCase):
    def test_build_expression(self):
        expr = sat_cfdi.build_expression("AAA010101AAA", "BBB020202BBB", "30000.00", "UUID-1")
        self.assertEqual(expr, "?re=AAA010101AAA&rr=BBB020202BBB&tt=30000.00&id=UUID-1")

    def test_parse_vigente(self):
        out = sat_cfdi.parse_consulta_response(VIGENTE_XML)
        self.assertEqual(out["estado"], "Vigente")
        self.assertEqual(out["validacion_efos"], "200")

    def test_parse_cancelado(self):
        self.assertEqual(sat_cfdi.parse_consulta_response(CANCELADO_XML)["estado"], "Cancelado")

    def test_connector_maps_vigente_to_valid(self):
        with mock.patch.object(
            sat_cfdi, "consulta_cfdi",
            return_value={"ok": True, "estado": "Vigente", "validacion_efos": "200"},
        ):
            s = connectors.fetch_cfdi(
                invoice_reference="INV-1", creditor_name="C", debtor_name="D",
                cfdi_uuid="U", issuer_rfc="AAA", receiver_rfc="BBB", total="100.00",
            )
        self.assertTrue(s["cfdi_valid"])
        self.assertEqual(s["_source"], "live")
        self.assertEqual(s["invoice_authenticity"], 1.0)

    def test_connector_maps_cancelado_to_invalid(self):
        with mock.patch.object(
            sat_cfdi, "consulta_cfdi",
            return_value={"ok": True, "estado": "Cancelado", "validacion_efos": "200"},
        ):
            s = connectors.fetch_cfdi(
                invoice_reference="INV-1", creditor_name="C", debtor_name="D",
                cfdi_uuid="U", issuer_rfc="AAA", receiver_rfc="BBB", total="100.00",
            )
        self.assertFalse(s["cfdi_valid"])  # cancelled → hard-gate fails downstream

    def test_connector_falls_back_to_stub_without_ids(self):
        s = connectors.fetch_cfdi(invoice_reference="INV-1", creditor_name="C", debtor_name="D")
        self.assertEqual(s["_source"], "stub")
        self.assertTrue(s["cfdi_valid"])

    def test_connector_fails_closed_when_sat_unreachable_with_ids(self):
        # Real fiscal IDs but SAT can't confirm them → must NOT be waved through on
        # optimistic stub values. cfdi_valid=False fails the hard gate downstream.
        with mock.patch.object(
            sat_cfdi, "consulta_cfdi", return_value={"ok": False, "error": "boom"},
        ):
            s = connectors.fetch_cfdi(
                invoice_reference="INV-1", creditor_name="C", debtor_name="D",
                cfdi_uuid="U", issuer_rfc="AAA", receiver_rfc="BBB", total="100.00",
            )
        self.assertEqual(s["_source"], "sat_unverified")
        self.assertFalse(s["cfdi_valid"])
        self.assertEqual(s["invoice_authenticity"], 0.0)
        self.assertEqual(s["_sat_error"], "boom")
        self.assertEqual(s["_sat_error"], "boom")
