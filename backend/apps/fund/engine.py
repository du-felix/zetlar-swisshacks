"""
The leverage engine + waterfall accounting.

This is the on-chain translation of simulation/ (the leveraged-factoring model),
reframed from a *serial re-hypothecation tower* into a *parallel diversified pool*
— same gearing, but idiosyncratic default risk is diversified instead of cascaded.

Two layers:
  1. compute_economics()  — the deterministic one-cycle waterfall:
         gross spread  →  mgmt fee  →  losses (junior-then-senior)  →
         senior coupon (capped)  →  junior residual (levered, uncapped).
  2. monte_carlo_tail()   — the honesty layer. A one-factor Gaussian copula over
         the book (Vasicek/CreditMetrics, same as the sim) so we report CVaR, not
         just VaR, and show how correlation moves mass into junior wipeout.

Everything is Decimal-in / float-for-stats / Decimal-out. No numpy: the tail uses
statistics.NormalDist + random.binomialvariate so it runs anywhere the API runs.
"""
from __future__ import annotations

import random
from decimal import Decimal
from statistics import NormalDist

from .models import StructuredPool

_N = NormalDist()
_Q = Decimal("0.0001")
_C = Decimal("0.01")


def _f(x) -> float:
    return float(x)


def _per_cycle(apr: float, cycle_days: int) -> float:
    return apr * cycle_days / 360.0


def _loss_given_default(advance_rate: float, recovery_rate: float) -> float:
    """Pool loss per $1 of defaulted face: we are out the advance, recover φ, and
    the exporter's holdback (1−α) was money we never paid. Floored at 0."""
    return max(0.0, advance_rate - recovery_rate)


def deployed(pool: StructuredPool, senior_capital: Decimal, junior_capital: Decimal) -> tuple[float, float, float]:
    """
    How much senior capital can actually be put to work, capped by the leverage
    target: 1 unit of junior first-loss supports (target_leverage − 1) units of
    senior. This is the same cap the XLS-66 cover_rate_minimum enforces on-ledger.
    Returns (deployed_senior, book, idle_senior).
    """
    S = _f(senior_capital)
    J = _f(junior_capital)
    if J <= 0:
        return 0.0, 0.0, S
    max_senior = (_f(pool.target_leverage) - 1.0) * J
    deployed_senior = min(S, max_senior)
    return deployed_senior, deployed_senior + J, S - deployed_senior


def compute_economics(pool: StructuredPool, senior_capital: Decimal, junior_capital: Decimal) -> dict:
    """
    Deterministic (expected-value) one-cycle waterfall for a book funded by
    `senior_capital` (debt) + `junior_capital` (first-loss equity).

    Leverage is structural: the junior equity carries the whole book's spread,
    paying the senior a capped coupon for the funding. Positive-carry only — if
    the gross spread can't clear the senior coupon + fees, leverage destroys value
    and we flag it (the central identity from the simulation).
    """
    J = _f(junior_capital)
    if J <= 0:
        J = 1e-9  # avoid div0; UI guards against an un-capitalised junior anyway

    deployed_senior, book, idle_senior = deployed(pool, senior_capital, junior_capital)
    leverage = book / J
    cover_ratio = J / deployed_senior if deployed_senior > 0 else 0.0

    cycle = pool.cycle_days
    g = _per_cycle(_f(pool.gross_spread_apr), cycle)
    m = _per_cycle(_f(pool.mgmt_fee_apr), cycle)
    sc = _per_cycle(_f(pool.senior_coupon_apr), cycle)
    lgd = _loss_given_default(_f(pool.advance_rate), _f(pool.recovery_rate))

    gross_income = book * g
    mgmt_fee = book * m
    expected_loss = book * _f(pool.base_default_prob) * lgd
    senior_coupon = deployed_senior * sc  # idle senior earns nothing — not levered

    # Waterfall: spread → fee → senior coupon → losses → junior keeps the rest.
    junior_residual = gross_income - mgmt_fee - senior_coupon - expected_loss
    junior_roe_cycle = junior_residual / J

    cycles_per_year = 360.0 / cycle
    junior_apr = junior_roe_cycle * cycles_per_year
    # Junior compounds — freed capital is recycled every cycle ("every day").
    junior_apy = (1.0 + junior_roe_cycle) ** cycles_per_year - 1.0 if junior_roe_cycle > -1 else -1.0

    carry_positive = _f(pool.gross_spread_apr) > (_f(pool.senior_coupon_apr) + _f(pool.mgmt_fee_apr))

    return {
        "senior_capital": senior_capital.quantize(_C),
        "deployed_senior": Decimal(str(deployed_senior)).quantize(_C),
        "idle_senior": Decimal(str(idle_senior)).quantize(_C),
        "junior_capital": junior_capital.quantize(_C),
        "book_size": Decimal(str(book)).quantize(_C),
        "leverage": Decimal(str(leverage)).quantize(Decimal("0.01")),
        "cover_ratio": Decimal(str(cover_ratio)).quantize(_Q),
        "gross_income": Decimal(str(gross_income)).quantize(_C),
        "mgmt_fee": Decimal(str(mgmt_fee)).quantize(_C),
        "expected_loss": Decimal(str(expected_loss)).quantize(_C),
        "senior_coupon": Decimal(str(senior_coupon)).quantize(_C),
        "junior_residual": Decimal(str(junior_residual)).quantize(_C),
        "junior_roe_cycle": Decimal(str(junior_roe_cycle)).quantize(_Q),
        "senior_apr": pool.senior_coupon_apr.quantize(_Q),
        "junior_apr": Decimal(str(junior_apr)).quantize(_Q),
        "junior_apy": Decimal(str(junior_apy)).quantize(_Q),
        "carry_positive": carry_positive,
    }


def stress_case(pool: StructuredPool, senior_capital: Decimal, junior_capital: Decimal) -> dict:
    """The bad day, deterministically: defaults spike ×stress_default_mult and
    cluster. Shows whether the junior is wiped and whether the senior is touched."""
    J = _f(junior_capital)
    deployed_senior, book, _idle = deployed(pool, senior_capital, junior_capital)
    cycle = pool.cycle_days
    g = _per_cycle(_f(pool.gross_spread_apr), cycle)
    sc = _per_cycle(_f(pool.senior_coupon_apr), cycle)
    lgd = _loss_given_default(_f(pool.advance_rate), _f(pool.recovery_rate))

    p_stress = min(1.0, _f(pool.base_default_prob) * _f(pool.stress_default_mult))
    loss = book * p_stress * lgd
    income = book * g
    junior_pnl = income - deployed_senior * sc - loss
    junior_wiped = junior_pnl <= -J
    senior_loss = max(0.0, -(junior_pnl + J))
    return {
        "stress_default_prob": Decimal(str(p_stress)).quantize(_Q),
        "stress_loss": Decimal(str(loss)).quantize(_C),
        "junior_pnl": Decimal(str(max(junior_pnl, -J))).quantize(_C),
        "junior_wiped": junior_wiped,
        "senior_loss": Decimal(str(senior_loss)).quantize(_C),
    }


def monte_carlo_tail(
    pool: StructuredPool,
    senior_capital: Decimal,
    junior_capital: Decimal,
    n_draws: int = 20000,
    seed: int = 12345,
) -> dict:
    """
    One-factor Gaussian copula over the book → junior ROE distribution → VaR/CVaR,
    junior wipeout probability, senior impairment probability.

    Per draw: a systemic factor Z sets the conditional default rate for the cycle
    (this is what manufactures correlation / clustering); the number of defaults is
    Binomial(n_invoices, p_conditional). Gross spread is earned deterministically;
    losses hit junior first, then senior.
    """
    J = _f(junior_capital)
    if J <= 0:
        return {
            "junior_var95": Decimal("0"), "junior_cvar95": Decimal("0"),
            "junior_wipeout_prob": Decimal("0"), "senior_impair_prob": Decimal("0"),
            "junior_mean": Decimal("0"), "junior_median": Decimal("0"), "names": 0, "n_draws": 0,
        }
    deployed_senior, book, _idle = deployed(pool, senior_capital, junior_capital)
    cycle = pool.cycle_days
    g = _per_cycle(_f(pool.gross_spread_apr), cycle)
    m = _per_cycle(_f(pool.mgmt_fee_apr), cycle)
    sc = _per_cycle(_f(pool.senior_coupon_apr), cycle)
    lgd = _loss_given_default(_f(pool.advance_rate), _f(pool.recovery_rate))

    p = _f(pool.base_default_prob)
    rho = _f(pool.correlation)
    n_inv = max(1, round(book / _f(pool.avg_invoice_face)))
    face = book / n_inv
    income = book * g
    mgmt = book * m
    senior_coupon = deployed_senior * sc

    thr = _N.inv_cdf(min(max(p, 1e-9), 1 - 1e-9))
    sqrt_rho = rho ** 0.5
    sqrt_1mrho = (1.0 - rho) ** 0.5

    rng = random.Random(seed)

    roes: list[float] = []
    wipeouts = 0
    senior_hits = 0
    for _ in range(n_draws):
        z = rng.gauss(0.0, 1.0)
        # Conditional default prob given the systemic shock (Vasicek).
        p_cond = _N.cdf((thr - sqrt_rho * z) / sqrt_1mrho) if sqrt_1mrho > 0 else (1.0 if z < thr else 0.0)
        p_cond = min(max(p_cond, 0.0), 1.0)
        try:
            defaults = rng.binomialvariate(n_inv, p_cond)  # py3.12+
        except AttributeError:  # pragma: no cover - older runtimes
            defaults = sum(1 for _ in range(n_inv) if rng.random() < p_cond)
        loss = defaults * face * lgd

        junior_pnl = income - mgmt - senior_coupon - loss
        if junior_pnl <= -J:
            senior_hits += 1
            wipeouts += 1
            junior_pnl = -J
        roes.append(junior_pnl / J)

    roes.sort()
    k = max(0, int(0.05 * len(roes)) - 1)
    var95 = roes[k]                                   # 5th-percentile ROE
    tail = roes[: k + 1]
    cvar95 = sum(tail) / len(tail) if tail else var95  # mean of the worst 5%
    mean = sum(roes) / len(roes)
    median = roes[len(roes) // 2]

    # Tail is reported PER CYCLE (one 60-day book), matching the simulation's
    # convention — annualising a rare loss is dishonest (it's floored at −100%
    # of equity). The mean per-cycle ROE annualises to the headline junior APR.
    return {
        "junior_var95": Decimal(str(var95)).quantize(_Q),
        "junior_cvar95": Decimal(str(cvar95)).quantize(_Q),
        "junior_mean": Decimal(str(mean)).quantize(_Q),
        "junior_median": Decimal(str(median)).quantize(_Q),
        "junior_wipeout_prob": Decimal(str(wipeouts / n_draws)).quantize(_Q),
        "senior_impair_prob": Decimal(str(senior_hits / n_draws)).quantize(_Q),
        "names": n_inv,
        "n_draws": n_draws,
    }


def project(pool: StructuredPool, senior_capital: Decimal, junior_capital: Decimal) -> dict:
    """Full institutional sheet: waterfall + stress + tail, in one call."""
    econ = compute_economics(pool, senior_capital, junior_capital)
    econ["stress"] = stress_case(pool, senior_capital, junior_capital)
    econ["tail"] = monte_carlo_tail(pool, senior_capital, junior_capital)
    return econ
