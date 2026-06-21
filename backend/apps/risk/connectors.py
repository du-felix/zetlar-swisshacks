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
import logging
import random

from . import sat_cfdi

logger = logging.getLogger(__name__)


def _rng(seed_text: str) -> random.Random:
    """A per-invoice deterministic RNG so mock signals are stable and varied."""
    digest = hashlib.sha256(seed_text.encode("utf-8")).hexdigest()
    return random.Random(int(digest[:16], 16))


def _stub_seller_history(invoice_reference: str, creditor_name: str) -> dict:
    """
    Seller payment history / dilution / concentration. These need the issuer's
    *authenticated* CFDI set (Complemento de Pago) — not public — so they stay
    stubbed until a PAC / fiscal-data integration with taxpayer consent exists.
    """
    r = _rng(f"cfdi::{invoice_reference}::{creditor_name}")
    return {
        "seller_dilution_rate": round(r.uniform(0.005, 0.06), 4),
        "seller_tenure_months": float(r.randint(8, 60)),
        "buyer_confirmed": r.random() > 0.15,
        "buyer_concentration_pct": round(r.uniform(0.04, 0.22), 3),
        "seller_concentration_pct": round(r.uniform(0.04, 0.20), 3),
    }


def fetch_cfdi(
    *,
    invoice_reference: str,
    creditor_name: str,
    debtor_name: str,
    cfdi_uuid: str = "",
    issuer_rfc: str = "",
    receiver_rfc: str = "",
    total: str | None = None,
) -> dict:
    """
    CFDI signals for one invoice.

    If the invoice carries real CFDI identifiers (UUID + issuer/receiver RFC +
    total), we validate it against SAT's **public** service for real — proving it
    is vigente (not cancelled) and that the issuer is not EFOS-blacklisted. The
    richer seller-history signals remain stubbed (they need authenticated data).

    Without identifiers (e.g. demo invoices) we fall back to a deterministic
    mock so the engine still runs end-to-end.
    """
    signals = _stub_seller_history(invoice_reference, creditor_name)

    have_ids = bool(cfdi_uuid and issuer_rfc and receiver_rfc and total is not None)
    if have_ids:
        result = sat_cfdi.consulta_cfdi(issuer_rfc, receiver_rfc, str(total), cfdi_uuid)
        if result.get("ok"):
            estado = (result.get("estado") or "").lower()
            efos = (result.get("validacion_efos") or "")
            is_vigente = estado == "vigente"
            # EFOS "200" = issuer not on the simulated-operations list; anything
            # else is a fraud flag that tanks authenticity.
            efos_clean = efos.strip() in ("200", "")
            signals.update(
                {
                    "cfdi_valid": is_vigente,
                    "invoice_authenticity": 1.0 if (is_vigente and efos_clean) else 0.0,
                    "_source": "live",
                    "_sat": {
                        "estado": result.get("estado"),
                        "es_cancelable": result.get("es_cancelable"),
                        "estatus_cancelacion": result.get("estatus_cancelacion"),
                        "validacion_efos": result.get("validacion_efos"),
                    },
                }
            )
            return signals
        # Real fiscal IDs were supplied but SAT could not confirm them. CFDI
        # validity is the strongest anti-fraud signal, so FAIL CLOSED: an invoice
        # we cannot validate is treated as not-valid (the cfdi_valid hard gate
        # DECLINEs / blocks auto-funding) rather than waved through on optimistic
        # stub values. Only invoices WITHOUT fiscal IDs use the demo stub below.
        signals.update(
            {
                "cfdi_valid": False,
                "invoice_authenticity": 0.0,
                "_source": "sat_unverified",
                "_sat_error": result.get("error"),
            }
        )
        return signals

    # No fiscal IDs (e.g. demo invoices) → deterministic mock so the engine still
    # runs end-to-end. Absence of IDs is not evidence of fraud; the live SAT gate
    # above is what guards real receivables.
    r = _rng(f"cfdi::{invoice_reference}::{creditor_name}")
    signals.update(
        {
            "cfdi_valid": True,
            "invoice_authenticity": round(r.uniform(0.9, 1.0), 3),
            "_source": "stub",
        }
    )
    return signals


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


def fetch_platform_history(*, creditor_address: str, creditor_name: str) -> dict:
    """
    The exporter's OWN track record on Float — read straight off the XRP Ledger.

    This is the opposite of a stub: it is REAL on-chain data. Every advance,
    repayment and default we have ever booked for this exporter is anchored to the
    ledger as an encrypted attestation (permanent, tamper-evident, Float-readable;
    see ``apps.xrpl_gateway.services.record_credit_event``). We read that history
    back and distil it into underwriting signals, so a borrower who has repaid
    before earns a better rate and one who has defaulted before is priced worse —
    with the evidence on a neutral shared ledger rather than in our private DB.

        → fills: platform_prior_deals, platform_prior_repaid,
                 platform_prior_defaults, platform_defaulted_amount

    Degrades safely: no address (non-custodial creditor) or an unreachable ledger
    returns a clean, zeroed history so the engine still scores.
    """
    empty = {
        "platform_prior_deals": 0,
        "platform_prior_repaid": 0,
        "platform_prior_defaults": 0,
        "platform_defaulted_amount": 0.0,
    }
    if not creditor_address:
        return {**empty, "_source": "none"}

    try:
        # Imported lazily so the pure-Python risk model carries no XRPL dependency
        # unless an address is actually present.
        from apps.xrpl_gateway import services

        events = services.read_credit_history(creditor_address)
    except Exception:  # ledger unreachable — score on the rest of the signals
        logger.warning(
            "fetch_platform_history degraded to zeroed history for creditor_address=%s",
            creditor_address,
            exc_info=True,
        )
        return {**empty, "_source": "error"}

    financed = repaid = defaults = 0
    defaulted_amount = 0.0
    for ev in events:
        payload = ev.get("payload", {})
        kind = str(payload.get("event", "")).upper()
        if kind == "FINANCED":
            financed += 1
        elif kind == "REPAID":
            repaid += 1
        elif kind == "DEFAULTED":
            defaults += 1
            try:
                defaulted_amount += float(payload.get("amount") or 0)
            except (TypeError, ValueError):
                pass

    return {
        "platform_prior_deals": financed,
        "platform_prior_repaid": repaid,
        "platform_prior_defaults": defaults,
        "platform_defaulted_amount": round(defaulted_amount, 2),
        "_source": "live",
    }
