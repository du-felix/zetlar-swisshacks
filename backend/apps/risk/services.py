"""
Orchestration seam for the risk engine: gather signals → score → persist.

This is the only place that wires external feeds (``connectors.py``) to the
pure scorecard (``scoring.py``) and the stored :class:`RiskAssessment`. Views
stay thin and call :func:`assess_invoice`.
"""
from __future__ import annotations

from dataclasses import fields
from decimal import Decimal

from apps.invoices.models import Invoice

from . import connectors
from .models import RiskAssessment
from .scoring import RiskInputs, score_invoice

# Which connector populates which provenance key in ``data_sources``.
_SOURCE_KEYS = ("cfdi", "buyer_credit", "macro", "sanctions", "platform_history")
_INPUT_FIELDS = {f.name for f in fields(RiskInputs)}


def _gather_from_connectors(invoice: Invoice) -> tuple[dict, dict]:
    """Pull every feed for an invoice. Returns (signals, provenance)."""
    cfdi = connectors.fetch_cfdi(
        invoice_reference=invoice.reference,
        creditor_name=invoice.creditor_name,
        debtor_name=invoice.debtor_name,
        cfdi_uuid=invoice.cfdi_uuid,
        issuer_rfc=invoice.issuer_rfc,
        receiver_rfc=invoice.receiver_rfc,
        total=str(invoice.amount),
    )
    credit = connectors.fetch_buyer_credit(debtor_name=invoice.debtor_name)
    macro = connectors.fetch_macro(
        debtor_name=invoice.debtor_name, creditor_name=invoice.creditor_name
    )
    sanctions = connectors.screen_sanctions(
        debtor_name=invoice.debtor_name, creditor_name=invoice.creditor_name
    )
    # The borrower's own on-chain credit history (real ledger data, not a stub).
    history = connectors.fetch_platform_history(
        creditor_address=invoice.creditor_address, creditor_name=invoice.creditor_name
    )

    # Pop non-signal metadata (SAT validation detail) into provenance for the UI.
    sat_detail = cfdi.pop("_sat", None)
    sat_error = cfdi.pop("_sat_error", None)
    provenance = {
        "cfdi": cfdi.pop("_source", "stub"),
        "buyer_credit": credit.pop("_source", "stub"),
        "macro": macro.pop("_source", "stub"),
        "sanctions": sanctions.pop("_source", "stub"),
        "platform_history": history.pop("_source", "none"),
    }
    if sat_detail:
        provenance["cfdi_sat"] = sat_detail
    if sat_error:
        provenance["cfdi_error"] = sat_error
    signals = {**cfdi, **credit, **macro, **sanctions, **history}
    # Terms come straight off the invoice, not a feed.
    if invoice.due_date:
        from datetime import date

        signals["term_days"] = max(0, (invoice.due_date - date.today()).days)
    return signals, provenance


def _clean(signals: dict) -> dict:
    """Keep only recognised RiskInputs fields."""
    return {k: v for k, v in signals.items() if k in _INPUT_FIELDS}


def assess_invoice(
    invoice: Invoice,
    *,
    refresh: tuple[str, ...] | None = None,
    overrides: dict | None = None,
    sync_advance_rate: bool = False,
) -> RiskAssessment:
    """
    Compute (or recompute) an invoice's risk assessment and persist it.

    - First run: pulls every connector feed.
    - ``refresh``: re-pull only these provenance keys (e.g. ("cfdi",)) — what the
      "Import from CFDI" / "Refresh credit" buttons trigger.
    - ``overrides``: manual signal values from an analyst (highest precedence).
    - ``sync_advance_rate``: if True and the invoice is still a DRAFT, write the
      risk-priced advance rate back onto the invoice so the existing on-chain
      ``finance`` flow uses it. (Mutation only happens on explicit POSTs.)
    """
    existing = RiskAssessment.objects.filter(invoice=invoice).first()

    # Start from prior signals (if any), else pull everything.
    if existing and existing.inputs:
        signals = dict(existing.inputs)
        provenance = dict(existing.data_sources)
        # The borrower's on-chain credit history is authoritative, live ledger
        # state — always re-read it (even from cache) so a default or repayment
        # booked since the last assessment immediately reprices the next advance.
        history = connectors.fetch_platform_history(
            creditor_address=invoice.creditor_address, creditor_name=invoice.creditor_name
        )
        provenance["platform_history"] = history.pop("_source", "none")
        signals.update(_clean(history))
    else:
        signals, provenance = _gather_from_connectors(invoice)
        refresh = None  # first run already pulled everything

    # Selective re-pull for the import buttons.
    if refresh:
        fresh, fresh_prov = _gather_from_connectors(invoice)
        feed_to_fields = {
            "cfdi": ("cfdi_valid", "invoice_authenticity", "seller_dilution_rate",
                     "seller_tenure_months", "buyer_confirmed",
                     "buyer_concentration_pct", "seller_concentration_pct", "term_days"),
            "buyer_credit": ("buyer_credit_score", "buyer_days_beyond_terms"),
            "macro": ("sector_risk", "tariff_exposure", "fx_volatility"),
            "sanctions": ("sanctions_clear",),
            "platform_history": (
                "platform_prior_deals", "platform_prior_repaid",
                "platform_prior_defaults", "platform_defaulted_amount",
            ),
        }
        for feed in refresh:
            for fname in feed_to_fields.get(feed, ()):  # noqa: PERF
                if fname in fresh:
                    signals[fname] = fresh[fname]
            if feed in fresh_prov:
                provenance[feed] = fresh_prov[feed]

    if overrides:
        signals.update(_clean(overrides))
        provenance["manual"] = "analyst"

    inputs = RiskInputs(**_clean(signals))
    result = score_invoice(inputs)

    assessment, _ = RiskAssessment.objects.update_or_create(
        invoice=invoice,
        defaults={
            "inputs": _clean(signals),
            "data_sources": provenance,
            "score": Decimal(str(round(result.score, 2))),
            "band": result.band,
            "decision": result.decision,
            "recommended_advance_rate": result.recommended_advance_rate,
            "default_probability": Decimal(str(round(result.default_probability, 4))),
            "implied_apr": (
                Decimal(str(round(result.implied_apr, 4)))
                if result.implied_apr is not None
                else None
            ),
            "breakdown": [f.to_dict() for f in result.factors],
            "gates": result.gates,
            "reasons": result.reasons,
        },
    )

    if (
        sync_advance_rate
        and invoice.status == Invoice.Status.DRAFT
        and result.recommended_advance_rate > 0
    ):
        invoice.advance_rate = result.recommended_advance_rate
        invoice.save(update_fields=["advance_rate", "updated_at"])

    return assessment
