"""
Buyer-anchored decisioning model for small-ticket, thin-file Mexican-exporter
receivables owed by US buyers.

    assess_invoice(invoice, buyer, exporter, context) -> AssessmentResult

Three layers (see ``weights.py`` for every number and its rationale):
  1. BUYER     — the primary credit; dominates the score. Confirmation is a gate.
  2. INVOICE   — verification HARD GATES (SAT-Vigente, EFOS-clean, RUG-unpledged,
                 consumed from apps.verification) + a CFDI-behaviour fraud score.
  3. EXPORTER  — thin-file friendly, down-weighted, FLOORED: sizes the limit,
                 never declines a buyer-confirmed invoice.

Then it prices structural de-risking: an insurance-aware advance rate, a
concentration-aware limit + reserve, expected loss, and net spread. Nothing here
is a black box — ``reasons`` and ``breakdown`` trace every output to an input.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from decimal import Decimal
from typing import Optional

from . import economics, weights

# On-chain track-record repricing. A prior default — a realised loss anchored on a
# tamper-evident shared ledger — raises the borrower's PD and cuts their advance;
# a proven repayment record does the opposite (capped). Deliberately rate-moving:
# this is the user-visible payoff of writing credit history to the chain.
TRACK_RECORD_DEFAULT_PD_ADD = 0.06        # +6pp PD per prior default
TRACK_RECORD_DEFAULT_ADVANCE_CUT = 0.03   # −3pp advance per prior default
TRACK_RECORD_REPAID_ADVANCE_BONUS = 0.005  # +0.5pp advance per clean repayment…
TRACK_RECORD_REPAID_BONUS_CAP = 0.02      # …capped at +2pp


# --------------------------------------------------------------------------- #
# Inputs                                                                       #
# --------------------------------------------------------------------------- #
@dataclass
class Buyer:
    """The US obligor — the credit we actually underwrite."""

    name: str
    credit_score: float = 70.0           # 0–100 normalised bureau score (D&B PAYDEX-like)
    financials_available: bool = False
    payment_history_dbt: float = 0.0     # avg days-beyond-terms, historically
    confirmed: bool = False              # buyer acknowledged/approved the invoice
    rating: Optional[str] = None         # external rating, if any (informational)
    country: str = "US"


@dataclass
class Exporter:
    """The Mexican seller — thin file, deliberately down-weighted."""

    name: str
    tenure_months: float = 0.0
    exports_per_year: int = 0
    cfdi_history_depth: int = 0          # count of historical CFDIs we can see
    country: str = "MX"

    # On-chain credit history with Float, read off the XRP Ledger (see
    # apps.risk.connectors.fetch_platform_history). A prior default is a realised
    # loss recorded on a permanent shared ledger — it must reprice the advance.
    prior_deals: int = 0
    prior_repaid: int = 0
    prior_defaults: int = 0
    defaulted_amount: float = 0.0


@dataclass
class InvoiceForAssessment:
    """The receivable + the verification gates + CFDI-behaviour fraud signals."""

    amount: Decimal
    currency: str = "USD"

    # Hard gates — populated from apps.verification (Prompt 1). Any False → DECLINE.
    sat_vigente: bool = True
    efos_clean: bool = True
    rug_unpledged: bool = True

    # CFDI-behaviour fraud signals.
    new_trading_relationship: bool = False
    issuer_cancellation_rate: float = 0.02
    amount_anomaly: bool = False
    round_tripping: bool = False
    ppd_pue_anomaly: bool = False

    @classmethod
    def from_verification(cls, amount, decision, **kwargs):
        """Build the gate fields from a ``VerificationDecision`` (apps.verification)."""
        sat = decision.signals.get("sat", {})
        rug = decision.signals.get("rug", {})
        return cls(
            amount=amount,
            sat_vigente=(sat.get("estado") == "Vigente"
                        and not sat.get("efos_flagged")
                        and not (sat.get("estatus_cancelacion") or "").lower().startswith("en proceso")),
            efos_clean=not sat.get("efos_flagged", False),
            rug_unpledged=not rug.get("pledged", False),
            **kwargs,
        )


@dataclass
class Context:
    """Portfolio state, insurance availability, and pricing knobs."""

    # Concentration (current share of book), for limit + reserve sizing.
    buyer_exposure_pct: float = 0.0
    exporter_exposure_pct: float = 0.0
    sector_exposure_pct: float = 0.0

    # Insurance.
    insurance_available: bool = True
    insured: bool = False
    insurer: Optional[str] = None
    insurance_coverage: float = weights.INSURANCE_COVERAGE_DEFAULT

    # Unit-economics knobs.
    discount_rate: float = weights.DEFAULT_DISCOUNT_RATE
    term_days: int = weights.DEFAULT_TERM_DAYS
    cost_of_capital: float = weights.DEFAULT_COST_OF_CAPITAL
    insurance_cost_rate: float = weights.DEFAULT_INSURANCE_COST_RATE


# --------------------------------------------------------------------------- #
# Output                                                                       #
# --------------------------------------------------------------------------- #
@dataclass
class AssessmentResult:
    decision: str                       # APPROVE | REVIEW | DECLINE
    advance_rate: float
    limit: float                        # max exposure (USD) we'd extend
    expected_loss: float                # USD, at the recommended cover
    priced_spread: float                # annualised net spread on deployed capital
    requires_insurance: bool
    reasons: list[str] = field(default_factory=list)
    score: float = 0.0
    breakdown: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return asdict(self)


def _clamp(v: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, v))


# --------------------------------------------------------------------------- #
# Layer sub-scores                                                            #
# --------------------------------------------------------------------------- #
def _buyer_score(b: Buyer) -> tuple[float, str]:
    credit = b.credit_score
    if not b.financials_available:
        credit = min(credit, weights.BUYER_NO_FINANCIALS_CAP)
    payment = _clamp(100.0 - min(b.payment_history_dbt * weights.DBT_POINTS_PER_DAY,
                                 weights.DBT_MAX_PENALTY))
    fw = weights.BUYER_FACTOR_WEIGHTS
    score = fw["creditworthiness"] * credit + fw["payment_history"] * payment
    note = (f"credit {credit:.0f}"
            f"{'' if b.financials_available else ' (no financials → capped)'}, "
            f"{b.payment_history_dbt:.0f}d beyond terms")
    return _clamp(score), note


def _exporter_score(e: Exporter) -> tuple[float, str]:
    w = weights.EXPORTER_FACTOR_WEIGHTS
    tenure = _clamp(min(e.tenure_months / weights.EXPORTER_TENURE_FULL_MONTHS, 1.0) * 100.0)
    freq = _clamp(min(e.exports_per_year / weights.EXPORTER_FREQUENCY_FULL, 1.0) * 100.0)
    depth = _clamp(min(e.cfdi_history_depth / weights.EXPORTER_CFDI_DEPTH_FULL, 1.0) * 100.0)
    raw = w["tenure"] * tenure + w["frequency"] * freq + w["cfdi_depth"] * depth
    score = max(weights.EXPORTER_SCORE_FLOOR, raw)  # floored: thin file can't sink the deal
    note = (f"tenure {e.tenure_months:.0f}mo, {e.exports_per_year}/yr, "
            f"{e.cfdi_history_depth} CFDIs (floored at {weights.EXPORTER_SCORE_FLOOR:.0f})")
    return _clamp(score), note


def _fraud_score(inv: InvoiceForAssessment) -> tuple[float, list[str]]:
    p = weights.FRAUD_PENALTIES
    score = 100.0
    flags: list[str] = []
    if inv.round_tripping:
        score -= p["round_tripping"]; flags.append("round-tripping")
    if inv.issuer_cancellation_rate > weights.CANCELLATION_RATE_THRESHOLD:
        score -= p["high_cancellation_rate"]; flags.append("high cancellation rate")
    if inv.amount_anomaly:
        score -= p["amount_anomaly"]; flags.append("amount anomaly")
    if inv.ppd_pue_anomaly:
        score -= p["ppd_pue_anomaly"]; flags.append("PPD/PUE anomaly")
    if inv.new_trading_relationship:
        score -= p["new_trading_relationship"]; flags.append("new relationship")
    return _clamp(score), flags


# --------------------------------------------------------------------------- #
# Pricing of structural de-risking                                            #
# --------------------------------------------------------------------------- #
def _pd_from_buyer(buyer_score: float) -> float:
    pd = (100.0 - buyer_score) / 100.0 * weights.PD_MAX_BUYER
    return max(weights.PD_FLOOR, pd)


def _base_advance(buyer_score: float) -> float:
    """Interpolate the uninsured advance across the financeable band [REVIEW,100]."""
    if buyer_score <= weights.REVIEW_THRESHOLD:
        return weights.ADVANCE_AT_FLOOR
    span = (buyer_score - weights.REVIEW_THRESHOLD) / (100.0 - weights.REVIEW_THRESHOLD)
    return weights.ADVANCE_AT_FLOOR + span * (weights.ADVANCE_AT_CEILING - weights.ADVANCE_AT_FLOOR)


def _limit(buyer_score: float, exporter_score: float, ctx: Context) -> tuple[float, list[str]]:
    """Size the exposure ceiling: buyer strength × exporter capacity × headroom."""
    reasons: list[str] = []
    span = _clamp((buyer_score - weights.REVIEW_THRESHOLD) /
                  (100.0 - weights.REVIEW_THRESHOLD), 0.0, 1.0)
    base = weights.LIMIT_AT_FLOOR + span * (weights.LIMIT_AT_CEILING - weights.LIMIT_AT_FLOOR)
    exporter_factor = exporter_score / 100.0  # thin exporter sizes the limit DOWN

    headrooms = {
        "buyer": (weights.MAX_BUYER_CONCENTRATION - ctx.buyer_exposure_pct)
                 / weights.MAX_BUYER_CONCENTRATION,
        "exporter": (weights.MAX_EXPORTER_CONCENTRATION - ctx.exporter_exposure_pct)
                    / weights.MAX_EXPORTER_CONCENTRATION,
        "sector": (weights.MAX_SECTOR_CONCENTRATION - ctx.sector_exposure_pct)
                  / weights.MAX_SECTOR_CONCENTRATION,
    }
    binding, headroom = min(headrooms.items(), key=lambda kv: kv[1])
    headroom_factor = _clamp(headroom, 0.0, 1.0)
    if headroom <= 0:
        reasons.append(f"Concentration breach on {binding} — limit cut to 0; needs portfolio headroom.")
    elif headroom < 0.34:
        reasons.append(f"{binding.capitalize()} concentration tight ({headroom*100:.0f}% headroom) — limit throttled.")

    return base * exporter_factor * headroom_factor, reasons


def _portfolio_reserve(ctx: Context) -> float:
    """Reserve grows with the most-concentrated obligor dimension."""
    worst = max(
        ctx.buyer_exposure_pct / weights.MAX_BUYER_CONCENTRATION,
        ctx.exporter_exposure_pct / weights.MAX_EXPORTER_CONCENTRATION,
        ctx.sector_exposure_pct / weights.MAX_SECTOR_CONCENTRATION,
    )
    return weights.PORTFOLIO_RESERVE_BASE * (1.0 + _clamp(worst, 0.0, 1.0))


# --------------------------------------------------------------------------- #
# Entry point                                                                  #
# --------------------------------------------------------------------------- #
def assess_invoice(
    invoice: InvoiceForAssessment,
    buyer: Buyer,
    exporter: Exporter,
    context: Optional[Context] = None,
) -> AssessmentResult:
    ctx = context or Context()
    reasons: list[str] = []
    face = float(invoice.amount)

    # --- 0. Verification HARD GATES (consumed from apps.verification) -------- #
    gate_fail = []
    if not invoice.sat_vigente:
        gate_fail.append("SAT not Vigente")
    if not invoice.efos_clean:
        gate_fail.append("issuer EFOS-flagged")
    if not invoice.rug_unpledged:
        gate_fail.append("RUG-pledged (double-financing)")
    if gate_fail:
        return AssessmentResult(
            decision="DECLINE", advance_rate=0.0, limit=0.0, expected_loss=0.0,
            priced_spread=0.0, requires_insurance=False,
            reasons=[f"Hard gate failed: {', '.join(gate_fail)}."],
            score=0.0,
            breakdown={"gates": {"sat_vigente": invoice.sat_vigente,
                                 "efos_clean": invoice.efos_clean,
                                 "rug_unpledged": invoice.rug_unpledged}},
        )

    # --- 1/2/3. Layer scores ------------------------------------------------- #
    b_score, b_note = _buyer_score(buyer)
    e_score, e_note = _exporter_score(exporter)
    f_score, f_flags = _fraud_score(invoice)

    lw = weights.LAYER_WEIGHTS
    score = lw["buyer"] * b_score + lw["invoice_behavior"] * f_score + lw["exporter"] * e_score

    # --- Pricing ------------------------------------------------------------- #
    # Buyer-driven PD anchors the insurance + base-advance decision (so a prior
    # default doesn't get silently papered over by auto-required insurance).
    pd = _pd_from_buyer(b_score)

    # On-chain credit memory: the exporter's OWN track record with us, read off the
    # ledger. A prior default raises the PRICED PD (→ higher expected loss, thinner
    # spread) and cuts the advance LAST so the headline rate always drops; a clean
    # repeat record is rewarded on the advance.
    track_reasons: list[str] = []
    pd_add = exporter.prior_defaults * TRACK_RECORD_DEFAULT_PD_ADD
    if exporter.prior_defaults > 0:
        track_advance_adj = -exporter.prior_defaults * TRACK_RECORD_DEFAULT_ADVANCE_CUT
        track_reasons.append(
            f"On-chain history: {exporter.prior_defaults} prior default(s) on Float "
            f"(${exporter.defaulted_amount:,.0f}) — PD raised, advance cut."
        )
    elif exporter.prior_repaid > 0:
        track_advance_adj = min(
            exporter.prior_repaid * TRACK_RECORD_REPAID_ADVANCE_BONUS,
            TRACK_RECORD_REPAID_BONUS_CAP,
        )
        track_reasons.append(
            f"On-chain history: {exporter.prior_repaid} prior repayment(s) on Float — "
            "proven track record rewarded."
        )
    else:
        track_advance_adj = 0.0

    # Insurance: required if the UNINSURED expected-loss rate (on the BUYER PD) is
    # too high. Decided before the track-record adjustments.
    base_adv = min(_base_advance(b_score), weights.ADVANCE_CAP)
    el_uninsured = economics.expected_loss(face_value=face, advance_rate=base_adv,
                                           pd=pd, insured=False)
    requires_insurance = el_uninsured.el_rate > weights.MAX_UNINSURED_EL_RATE and ctx.insurance_available

    use_insurance = ctx.insured or requires_insurance
    advance_rate = base_adv + (weights.INSURANCE_ADVANCE_BONUS if use_insurance else 0.0)
    advance_rate = min(advance_rate, weights.ADVANCE_CAP)
    # Track-record repricing applied LAST → a prior default always lowers the rate.
    advance_rate = min(max(advance_rate + track_advance_adj, 0.0), weights.ADVANCE_CAP)

    # The PRICED PD (buyer PD + on-chain default penalty) drives expected loss + economics.
    pd_priced = min(0.5, pd + pd_add)
    el = economics.expected_loss(
        face_value=face, advance_rate=advance_rate, pd=pd_priced,
        insured=use_insurance, insurance_coverage=ctx.insurance_coverage,
    )
    econ = economics.unit_economics(
        face_value=face, advance_rate=advance_rate, el=el, insured=use_insurance,
        discount_rate=ctx.discount_rate, term_days=ctx.term_days,
        cost_of_capital=ctx.cost_of_capital, insurance_cost_rate=ctx.insurance_cost_rate,
    )

    limit, limit_reasons = _limit(b_score, e_score, ctx)
    reserve = _portfolio_reserve(ctx)
    reasons.extend(limit_reasons)

    # --- Decision ------------------------------------------------------------ #
    if score >= weights.APPROVE_THRESHOLD:
        if weights.CONFIRMATION_REQUIRED_FOR_APPROVE and not buyer.confirmed:
            decision = "REVIEW"
            reasons.append("Strong score but invoice UNCONFIRMED by buyer → hold for confirmation.")
        elif requires_insurance and not ctx.insured:
            decision = "APPROVE"
            reasons.append("Approve CONDITIONAL on binding trade-credit cover (uninsured EL too high).")
        else:
            decision = "APPROVE"
            reasons.append(f"Score {score:.0f}/100 clears approval ({weights.APPROVE_THRESHOLD:.0f}); buyer-confirmed.")
    elif score >= weights.REVIEW_THRESHOLD:
        decision = "REVIEW"
        reasons.append(f"Score {score:.0f}/100 is financeable but warrants manual review.")
    else:
        decision = "DECLINE"
        advance_rate, limit = 0.0, 0.0
        reasons.append(f"Score {score:.0f}/100 below the financeable floor ({weights.REVIEW_THRESHOLD:.0f}).")

    if limit <= 0 and decision != "DECLINE":
        decision = "REVIEW"
        reasons.append("Limit is 0 (concentration) — cannot fund until headroom frees up.")

    # The buyer-anchoring thesis, made explicit when it carries the deal.
    if buyer.confirmed and b_score >= 75 and e_score <= weights.EXPORTER_SCORE_FLOOR + 5:
        reasons.append("Buyer-anchored: confirmed strong buyer overrides the thin exporter file.")
    if f_flags:
        reasons.append("Fraud flags: " + ", ".join(f_flags) + ".")
    # On-chain credit history (surfaced after the structural reasons) — the part a
    # defaulter can't argue with, because it lives on the ledger.
    reasons.extend(track_reasons)

    return AssessmentResult(
        decision=decision,
        advance_rate=round(advance_rate, 4),
        limit=round(limit, 2),
        expected_loss=round(el.expected_loss, 2),
        priced_spread=round(econ.net_spread_annualized, 4),
        requires_insurance=requires_insurance,
        reasons=reasons,
        score=round(score, 1),
        breakdown={
            "layers": {
                "buyer": {"score": round(b_score, 1), "weight": lw["buyer"], "note": b_note},
                "invoice_behavior": {"score": round(f_score, 1), "weight": lw["invoice_behavior"], "flags": f_flags},
                "exporter": {"score": round(e_score, 1), "weight": lw["exporter"], "note": e_note},
            },
            "pd": round(pd_priced, 4),
            "advance_rate_base_uninsured": round(base_adv, 4),
            "insurance_used": use_insurance,
            "expected_loss": el.to_dict(),
            "economics": econ.to_dict(),
            "portfolio_reserve_rate": round(reserve, 4),
            "track_record": {
                "prior_deals": exporter.prior_deals,
                "prior_repaid": exporter.prior_repaid,
                "prior_defaults": exporter.prior_defaults,
                "defaulted_amount": round(exporter.defaulted_amount, 2),
                "pd_add": round(pd_add, 4),
                "advance_adjustment": round(track_advance_adj, 4),
                "source": "xrpl",
            },
        },
    )
