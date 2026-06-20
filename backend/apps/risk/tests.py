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

    def test_connector_falls_back_when_sat_unreachable(self):
        with mock.patch.object(
            sat_cfdi, "consulta_cfdi", return_value={"ok": False, "error": "boom"},
        ):
            s = connectors.fetch_cfdi(
                invoice_reference="INV-1", creditor_name="C", debtor_name="D",
                cfdi_uuid="U", issuer_rfc="AAA", receiver_rfc="BBB", total="100.00",
            )
        self.assertEqual(s["_source"], "stub")
        self.assertEqual(s["_sat_error"], "boom")
