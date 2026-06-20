"""
Receivables-underwriting scorecard — the heart of the risk engine.

Pure, deterministic, no I/O. Given a :class:`RiskInputs` bundle it returns a
:class:`RiskResult`: a 0–100 score, a letter grade, an APPROVE/REVIEW/DECLINE
decision, a risk-priced advance rate, an estimated default probability, and a
transparent factor-by-factor breakdown.

We deliberately use an *explainable weighted scorecard* rather than a black-box
model: every number shown on the dashboard can be traced back to a single
input. That is what an underwriter (and a judge) wants to see.

Methodology and where real data feeds plug in: ``docs/10-risk-engine.md``.

In non-recourse export factoring you collect from the *buyer*, so buyer credit
dominates; the *seller* is where fraud and delivery risk live. The five scored
factors below reflect that, sitting behind three hard gates that can veto any
deal outright.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal


# --- Tunable model constants --------------------------------------------------
# Factor weights (must sum to 1.0). Buyer credit dominates non-recourse factoring;
# the borrower's own on-chain track record with us is the second new pillar — a
# proven repayer is cheaper to fund, a prior defaulter is priced worse.
WEIGHTS = {
    "buyer_credit": 0.30,
    "seller": 0.20,
    "invoice": 0.12,
    "concentration": 0.08,
    "macro": 0.15,
    "track_record": 0.15,
}

APPROVE_THRESHOLD = 70.0   # score ≥ → APPROVE
REVIEW_THRESHOLD = 55.0    # REVIEW_THRESHOLD ≤ score < APPROVE → REVIEW; below → DECLINE

# Advance rate is interpolated across the financeable band [REVIEW, 100].
ADVANCE_AT_FLOOR = Decimal("0.92")    # advance at the REVIEW threshold
ADVANCE_AT_CEILING = Decimal("0.975")  # advance at a perfect score
MAX_DEFAULT_PROB = 0.12               # PD at the financeable floor


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


@dataclass
class RiskInputs:
    """
    Normalised underwriting signals. Each field documents its source so it is
    obvious which feed populates it (see ``connectors.py``). Defaults are
    deliberately neutral-to-conservative so a partially-populated invoice still
    scores, flagged as ``estimated`` upstream.
    """

    # --- Hard gates (any False → automatic DECLINE) ---
    cfdi_valid: bool = True            # invoice exists & uncancelled in SAT/CFDI
    not_double_financed: bool = True   # not already pledged to another factor
    sanctions_clear: bool = True       # both parties clear OFAC/EU/UN lists

    # --- Buyer (debtor) credit — 35% | source: credit bureau (D&B/Experian) + CFDI ---
    buyer_credit_score: float = 70.0       # 0–100, higher = stronger payer
    buyer_days_beyond_terms: float = 0.0   # avg days paid late, historically

    # --- Seller (creditor) fraud & delivery — 25% | source: CFDI history ---
    seller_dilution_rate: float = 0.02     # 0–1 share of invoices later credited/disputed
    seller_tenure_months: float = 24.0     # trading history length
    invoice_authenticity: float = 1.0      # 0–1 confidence the invoice is genuine (CFDI match)

    # --- Invoice / terms — 15% | source: CFDI + buyer confirmation ---
    buyer_confirmed: bool = True           # buyer acknowledged the receivable
    term_days: int = 60                    # days until due

    # --- Concentration — 10% | source: our own portfolio ---
    buyer_concentration_pct: float = 0.10  # 0–1 share of book exposed to this buyer
    seller_concentration_pct: float = 0.10  # 0–1 share of book from this seller

    # --- Country / macro / FX — 15% | source: macro + trade-policy feeds ---
    sector_risk: float = 0.2               # 0–1, higher = more cyclical/fragile
    tariff_exposure: float = 0.2           # 0–1, exposure to tariff/trade-policy shocks
    fx_volatility: float = 0.2             # 0–1, peso volatility over the hold period

    # --- On-chain track record — 15% | source: encrypted credit history on XRPL ---
    # The borrower's OWN history on Float, read back off the ledger (see
    # connectors.fetch_platform_history). A clean repayment record earns a better
    # rate; a prior default is penalised hard — that is the whole point of writing
    # this history to a permanent shared ledger only we can fully read.
    platform_prior_deals: int = 0          # advances we have booked for this seller
    platform_prior_repaid: int = 0         # of those, repaid in full at maturity
    platform_prior_defaults: int = 0       # of those, defaulted on us
    platform_defaulted_amount: float = 0.0  # USD lost to those defaults


@dataclass
class FactorScore:
    key: str
    label: str
    weight: float
    score: float          # 0–100 sub-score
    contribution: float   # weight * score
    note: str

    def to_dict(self) -> dict:
        return {
            "key": self.key,
            "label": self.label,
            "weight": round(self.weight, 4),
            "score": round(self.score, 1),
            "contribution": round(self.contribution, 2),
            "note": self.note,
        }


@dataclass
class RiskResult:
    score: float
    band: str
    decision: str  # APPROVE | REVIEW | DECLINE
    recommended_advance_rate: Decimal
    default_probability: float
    implied_apr: float | None
    factors: list[FactorScore] = field(default_factory=list)
    gates: dict = field(default_factory=dict)
    reasons: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "score": round(self.score, 1),
            "band": self.band,
            "decision": self.decision,
            "recommended_advance_rate": str(self.recommended_advance_rate),
            "default_probability": round(self.default_probability, 4),
            "implied_apr": round(self.implied_apr, 4) if self.implied_apr is not None else None,
            "factors": [f.to_dict() for f in self.factors],
            "gates": self.gates,
            "reasons": self.reasons,
        }


# --- Per-factor sub-scores (each returns 0–100) -------------------------------
def _score_buyer_credit(i: RiskInputs) -> FactorScore:
    penalty = min(i.buyer_days_beyond_terms * 2.0, 40.0)
    score = _clamp(i.buyer_credit_score - penalty)
    note = f"Bureau score {i.buyer_credit_score:.0f}/100, avg {i.buyer_days_beyond_terms:.0f}d beyond terms"
    return FactorScore("buyer_credit", "Buyer credit", WEIGHTS["buyer_credit"], score,
                       WEIGHTS["buyer_credit"] * score, note)


def _score_seller(i: RiskInputs) -> FactorScore:
    dilution_score = _clamp(100.0 - i.seller_dilution_rate * 100.0 * 5.0)
    tenure_score = _clamp(min(i.seller_tenure_months / 24.0, 1.0) * 100.0)
    authenticity_score = _clamp(i.invoice_authenticity * 100.0)
    score = 0.5 * dilution_score + 0.25 * tenure_score + 0.25 * authenticity_score
    note = (f"Dilution {i.seller_dilution_rate * 100:.1f}%, tenure {i.seller_tenure_months:.0f}mo, "
            f"authenticity {i.invoice_authenticity * 100:.0f}%")
    return FactorScore("seller", "Seller fraud & delivery", WEIGHTS["seller"], score,
                       WEIGHTS["seller"] * score, note)


def _score_invoice(i: RiskInputs) -> FactorScore:
    confirmed_score = 100.0 if i.buyer_confirmed else 50.0
    term_score = _clamp(100.0 - max(0.0, i.term_days - 90) * 1.0)
    score = 0.6 * confirmed_score + 0.4 * term_score
    note = (f"{'Buyer-confirmed' if i.buyer_confirmed else 'Unconfirmed'}, "
            f"{i.term_days}-day terms")
    return FactorScore("invoice", "Invoice validity", WEIGHTS["invoice"], score,
                       WEIGHTS["invoice"] * score, note)


def _score_concentration(i: RiskInputs) -> FactorScore:
    buyer_score = _clamp(100.0 - i.buyer_concentration_pct * 100.0 * 2.0)
    seller_score = _clamp(100.0 - i.seller_concentration_pct * 100.0 * 2.0)
    score = 0.5 * buyer_score + 0.5 * seller_score
    note = (f"Buyer {i.buyer_concentration_pct * 100:.0f}% / seller "
            f"{i.seller_concentration_pct * 100:.0f}% of book")
    return FactorScore("concentration", "Concentration", WEIGHTS["concentration"], score,
                       WEIGHTS["concentration"] * score, note)


def _score_macro(i: RiskInputs) -> FactorScore:
    risk = i.sector_risk * 0.4 + i.tariff_exposure * 0.4 + i.fx_volatility * 0.2
    score = _clamp(100.0 - risk * 100.0)
    note = (f"Sector {i.sector_risk * 100:.0f}%, tariff {i.tariff_exposure * 100:.0f}%, "
            f"FX {i.fx_volatility * 100:.0f}%")
    return FactorScore("macro", "Country / macro / FX", WEIGHTS["macro"], score,
                       WEIGHTS["macro"] * score, note)


def _score_track_record(i: RiskInputs) -> FactorScore:
    """
    The borrower's on-chain history with Float. First-timers score at a cautious
    neutral (we have no evidence either way); proven repayers climb toward 100;
    each prior default is a severe, deliberately rate-moving penalty.
    """
    settled = i.platform_prior_repaid + i.platform_prior_defaults
    if i.platform_prior_deals == 0 and settled == 0:
        return FactorScore(
            "track_record", "On-chain track record", WEIGHTS["track_record"], 65.0,
            WEIGHTS["track_record"] * 65.0, "No prior Float history — first-time borrower",
        )
    base = 70.0 + min(i.platform_prior_repaid, 5) * 6.0   # up to +30 for a clean record
    penalty = i.platform_prior_defaults * 45.0            # each default is a severe hit
    score = _clamp(base - penalty)
    total = max(i.platform_prior_deals, settled)
    repaid_note = f"{i.platform_prior_repaid}/{total} repaid" if total else "no settled deals"
    if i.platform_prior_defaults:
        note = f"{i.platform_prior_defaults} prior default(s) on Float — {repaid_note}"
    else:
        note = f"Clean Float track record — {repaid_note}"
    return FactorScore("track_record", "On-chain track record", WEIGHTS["track_record"], score,
                       WEIGHTS["track_record"] * score, note)


def _band(score: float) -> str:
    if score >= 80:
        return "A"
    if score >= 70:
        return "B"
    if score >= 60:
        return "C"
    if score >= REVIEW_THRESHOLD:
        return "D"
    return "F"


def _advance_rate(score: float) -> Decimal:
    """Risk-price the advance: interpolate across the financeable band."""
    if score < REVIEW_THRESHOLD:
        return Decimal("0")
    span = Decimal(str((score - REVIEW_THRESHOLD) / (100.0 - REVIEW_THRESHOLD)))
    rate = ADVANCE_AT_FLOOR + span * (ADVANCE_AT_CEILING - ADVANCE_AT_FLOOR)
    return rate.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def _default_probability(score: float) -> float:
    return max(0.003, min(MAX_DEFAULT_PROB, (100.0 - score) / 100.0 * MAX_DEFAULT_PROB))


def score_invoice(inputs: RiskInputs) -> RiskResult:
    """Run the full scorecard. Pure: same inputs → same result, always."""
    gates = {
        "cfdi_valid": inputs.cfdi_valid,
        "not_double_financed": inputs.not_double_financed,
        "sanctions_clear": inputs.sanctions_clear,
    }
    gate_labels = {
        "cfdi_valid": "Invoice verified in CFDI/SAT",
        "not_double_financed": "Not already financed elsewhere",
        "sanctions_clear": "Sanctions screening clear",
    }

    factors = [
        _score_buyer_credit(inputs),
        _score_seller(inputs),
        _score_invoice(inputs),
        _score_concentration(inputs),
        _score_macro(inputs),
        _score_track_record(inputs),
    ]
    score = sum(f.contribution for f in factors)
    band = _band(score)

    reasons: list[str] = []
    failed_gates = [k for k, ok in gates.items() if not ok]

    if failed_gates:
        decision = "DECLINE"
        band = "F"
        for k in failed_gates:
            reasons.append(f"Hard gate failed: {gate_labels[k]}.")
        advance = Decimal("0")
    elif score >= APPROVE_THRESHOLD:
        decision = "APPROVE"
        advance = _advance_rate(score)
        reasons.append(f"Score {score:.0f}/100 clears the approval bar ({APPROVE_THRESHOLD:.0f}).")
    elif score >= REVIEW_THRESHOLD:
        decision = "REVIEW"
        advance = _advance_rate(score)
        reasons.append(f"Score {score:.0f}/100 is financeable but warrants a manual review.")
    else:
        decision = "DECLINE"
        advance = Decimal("0")
        reasons.append(f"Score {score:.0f}/100 is below the financeable floor ({REVIEW_THRESHOLD:.0f}).")

    # On-chain credit memory: make the borrower's own history explicit — it is the
    # part of the score a defaulter can't argue with, because it lives on the ledger.
    if inputs.platform_prior_defaults > 0:
        reasons.append(
            f"On-chain history: {inputs.platform_prior_defaults} prior default(s) on Float "
            f"(${inputs.platform_defaulted_amount:,.0f}) — advance rate priced down."
        )
    elif inputs.platform_prior_repaid > 0:
        reasons.append(
            f"On-chain history: {inputs.platform_prior_repaid} prior repayment(s) on Float — "
            "proven track record rewarded."
        )

    # Lowest-scoring factor, surfaced as the headline risk driver.
    if factors:
        weakest = min(factors, key=lambda f: f.score)
        if weakest.score < 70:
            reasons.append(f"Main driver: {weakest.label.lower()} ({weakest.score:.0f}/100).")

    pd = _default_probability(score)
    implied_apr: float | None = None
    if advance > 0 and inputs.term_days > 0:
        fee_rate = (Decimal("1") - advance)
        implied_apr = float(fee_rate / advance) * (365.0 / inputs.term_days)

    return RiskResult(
        score=score,
        band=band,
        decision=decision,
        recommended_advance_rate=advance,
        default_probability=pd,
        implied_apr=implied_apr,
        factors=factors,
        gates={k: {"label": gate_labels[k], "passed": v} for k, v in gates.items()},
        reasons=reasons,
    )
