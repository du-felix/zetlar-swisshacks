"""
Deterministic economics: one invoice → the levered, recycled equity return.
Pure stdlib. Mirrors backend/apps/risk/economics.py for the deal level, then
adds the capital-structure (leverage) and recycling layers.
"""
from __future__ import annotations
from . import params as P


def unit_economics(face=None, advance_rate=None, pd=None, insured=False):
    """Per-deal P&L for one ~60-day hold (matches apps/risk/economics.py)."""
    face = P.FACE_AVG if face is None else face
    advance_rate = P.ADVANCE_RATE if advance_rate is None else advance_rate
    pd = P.PD_TERM if pd is None else pd
    ead = face * advance_rate
    lgd = P.LGD_BASE * (1.0 - P.INSURANCE_COVERAGE) if insured else P.LGD_BASE
    el = pd * lgd * ead
    fee = P.DISCOUNT_RATE * face
    funding = ead * P.COST_OF_CAPITAL * P.YEAR_FRACTION
    insurance = ead * P.INSURANCE_RATE * P.YEAR_FRACTION if insured else 0.0
    net = fee - funding - insurance - el
    return {
        "insured": insured, "face": face, "advance": ead, "term_days": P.TERM_DAYS,
        "discount_fee": fee, "funding_cost": funding, "insurance_cost": insurance,
        "expected_loss": el, "net_profit": net,
        "net_spread_annualized": net / ead / P.YEAR_FRACTION if ead else 0.0,
        "gross_yield_on_advance_apr": (fee / ead) * P.CYCLES_PER_YEAR if ead else 0.0,
    }


def leverage_economics(leverage=None, pd=None, insured=True):
    """
    Per-cycle waterfall for $1 of equity at `leverage`× (book = L, senior = L−1).
    Returns the equity ROE/cycle, simple APR and compounded APY (recycling).
    """
    L = P.TARGET_LEVERAGE if leverage is None else leverage
    pd = P.PD_TERM if pd is None else pd
    lgd = P.LGD_BASE * (1.0 - P.INSURANCE_COVERAGE) if insured else P.LGD_BASE
    yf = P.YEAR_FRACTION

    gross_fee = P.DISCOUNT_RATE * (L / P.ADVANCE_RATE)   # fee on FACE; deployed advances = L
    senior_coupon = (L - 1.0) * P.COST_OF_CAPITAL * yf
    mgmt = L * P.MGMT_FEE * yf
    expected_loss = pd * lgd * L                          # EAD = L advances
    insurance = (L * P.INSURANCE_RATE * yf) if insured else 0.0

    roe_cycle = gross_fee - senior_coupon - mgmt - expected_loss - insurance
    apr = roe_cycle * P.CYCLES_PER_YEAR
    apy = (1.0 + roe_cycle) ** P.CYCLES_PER_YEAR - 1.0 if roe_cycle > -1 else -1.0
    carry_positive = gross_fee > (senior_coupon + mgmt)
    return {
        "leverage": L, "insured": insured, "equity_pct_of_book": 1.0 / L,
        "gross_fee_cycle": gross_fee, "senior_coupon_cycle": senior_coupon,
        "mgmt_cycle": mgmt, "expected_loss_cycle": expected_loss, "insurance_cycle": insurance,
        "roe_cycle": roe_cycle, "apr": apr, "apy": apy, "carry_positive": carry_positive,
    }


def compound(start, apy, years):
    return start * (1.0 + apy) ** years
