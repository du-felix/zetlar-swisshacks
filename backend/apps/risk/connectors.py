"""
External data connectors for the risk engine.

⚠️  THESE ARE STUBS.  Real underwriting pulls from:

  • CFDI / SAT (Mexico's mandatory e-invoicing) — invoice authenticity &
    cancellation status, the seller's full sales history, real payment dates
    (via the "Complemento de Pago"), dilution and concentration. Integrate
    through a PAC (Proveedor Autorizado de Certificación) or a fiscal-data
    aggregator, authorised with the taxpayer's RFC + CIEC / e.firma.
        → fills: cfdi_valid, invoice_authenticity, seller_dilution_rate,
                 seller_tenure_months, buyer_days_beyond_terms, *_concentration_pct

  • Buyer credit bureau — Dun & Bradstreet (PAYDEX), Experian Business or
    Creditsafe for the US buyer's creditworthiness.
        → fills: buyer_credit_score, buyer_days_beyond_terms

  • Sanctions screening — OFAC SDN, EU and UN consolidated lists.
        → fills: sanctions_clear

Until those integrations exist, each connector returns clearly-labelled,
*deterministic* mock signals derived from the invoice, so the engine and the UI
work end-to-end. To go live, replace each function body with the real API call;
the returned dict (a partial set of ``RiskInputs`` fields) is the contract the
scoring engine consumes — nothing else changes.

The frontend "Import from CFDI" / "Refresh credit" buttons call the endpoints
that wrap these connectors, and the assessment records, per feed, whether the
data is ``stub`` or ``live`` (see ``RiskAssessment.data_sources``).
"""
from __future__ import annotations

import hashlib
import random


def _rng(seed_text: str) -> random.Random:
    """A per-invoice deterministic RNG so mock signals are stable and varied."""
    digest = hashlib.sha256(seed_text.encode("utf-8")).hexdigest()
    return random.Random(int(digest[:16], 16))


def fetch_cfdi(*, invoice_reference: str, creditor_name: str, debtor_name: str) -> dict:
    """
    STUB for CFDI/SAT. Returns invoice-authenticity, seller history and
    concentration signals. Replace with a real PAC / fiscal-data lookup keyed on
    the seller's RFC and the invoice UUID.
    """
    r = _rng(f"cfdi::{invoice_reference}::{creditor_name}")
    return {
        "cfdi_valid": True,
        "invoice_authenticity": round(r.uniform(0.9, 1.0), 3),
        "seller_dilution_rate": round(r.uniform(0.005, 0.06), 4),
        "seller_tenure_months": float(r.randint(8, 60)),
        "buyer_confirmed": r.random() > 0.15,
        "buyer_concentration_pct": round(r.uniform(0.04, 0.22), 3),
        "seller_concentration_pct": round(r.uniform(0.04, 0.20), 3),
        "_source": "stub",
    }


def fetch_buyer_credit(*, debtor_name: str) -> dict:
    """
    STUB for a business credit bureau. Returns the US buyer's credit strength.
    Replace with a D&B / Experian Business / Creditsafe lookup keyed on the
    debtor's legal name or DUNS number.
    """
    r = _rng(f"credit::{debtor_name}")
    return {
        "buyer_credit_score": float(r.randint(58, 94)),
        "buyer_days_beyond_terms": float(r.randint(0, 14)),
        "_source": "stub",
    }


def fetch_macro(*, debtor_name: str, creditor_name: str) -> dict:
    """
    STUB for sector / trade-policy / FX feeds. Replace with sector indices,
    a tariff/HS-code exposure model and a peso-volatility feed.
    """
    r = _rng(f"macro::{creditor_name}::{debtor_name}")
    return {
        "sector_risk": round(r.uniform(0.1, 0.45), 3),
        "tariff_exposure": round(r.uniform(0.1, 0.5), 3),
        "fx_volatility": round(r.uniform(0.1, 0.4), 3),
        "_source": "stub",
    }


def screen_sanctions(*, debtor_name: str, creditor_name: str) -> dict:
    """
    STUB for sanctions screening (OFAC/EU/UN). The mock clears everyone; wire in
    a real screening provider before any production use.
    """
    return {"sanctions_clear": True, "_source": "stub"}
