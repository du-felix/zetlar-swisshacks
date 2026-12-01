"""
The honesty layer: a one-factor Gaussian copula (Vasicek / CreditMetrics) over the
book → the equity-return distribution → VaR, CVaR, P(ruin). Plus the leverage and
correlation sweeps that produce "the knee" and the "~10×" claim.

Pure stdlib (statistics.NormalDist + random) so anyone can run it; deterministic
via params.MC_SEED.
"""
from __future__ import annotations
import random
from statistics import NormalDist
from . import params as P

_N = NormalDist()


def equity_return_distribution(leverage, pd=None, correlation=None, insured=True,
                               draws=None, seed=None):
    """Monte-Carlo of the equity (junior) per-cycle ROE; loss hits equity first."""
    pd = P.PD_TERM if pd is None else pd
    rho = P.CORRELATION_BASE if correlation is None else correlation
    draws = P.MC_DRAWS if draws is None else draws
    seed = P.MC_SEED if seed is None else seed
    L = leverage
    lgd = P.LGD_BASE * (1.0 - P.INSURANCE_COVERAGE) if insured else P.LGD_BASE
    yf = P.YEAR_FRACTION

    n_names = max(1, round(L / (P.FACE_AVG * P.ADVANCE_RATE / P.EQUITY) / 1.0)) if False else max(1, round((L * P.EQUITY) / (P.FACE_AVG * P.ADVANCE_RATE)))
    income = P.DISCOUNT_RATE * (L / P.ADVANCE_RATE)                 # gross fee / cycle (per $1 equity)
    fixed = (L - 1.0) * P.COST_OF_CAPITAL * yf + L * P.MGMT_FEE * yf + (L * P.INSURANCE_RATE * yf if insured else 0.0)
    loss_per_default = (L / n_names) * lgd                          # equity loss per defaulting name

    thr = _N.inv_cdf(min(max(pd, 1e-9), 1 - 1e-9))
    s_rho, s_1mrho = rho ** 0.5, (1.0 - rho) ** 0.5
    rng = random.Random(seed)
    roes = []
    wipeouts = 0
    for _ in range(draws):
        z = rng.gauss(0.0, 1.0)
        p_cond = _N.cdf((thr - s_rho * z) / s_1mrho) if s_1mrho > 0 else (1.0 if z < thr else 0.0)
        try:
            d = rng.binomialvariate(n_names, min(max(p_cond, 0.0), 1.0))
        except AttributeError:
            d = sum(1 for _ in range(n_names) if rng.random() < p_cond)
        roe = income - fixed - d * loss_per_default
        if roe <= -1.0:
            roe = -1.0
            wipeouts += 1
        roes.append(roe)
    roes.sort()
    k = max(0, int(0.05 * len(roes)) - 1)
    var95 = roes[k]
    cvar95 = sum(roes[:k + 1]) / (k + 1)
    mean = sum(roes) / len(roes)
    return {
        "leverage": L, "correlation": rho, "insured": insured, "names": n_names,
        "mean_roe_cycle": mean, "var95_cycle": var95, "cvar95_cycle": cvar95,
        "p_ruin": wipeouts / draws,
    }


def leverage_sweep(levs=(1.5, 2, 2.7, 3, 4, 5, 6.4, 8, 10), insured=True):
    """Mean ROE vs P(ruin) across leverage — locates the knee."""
    return [equity_return_distribution(L, insured=insured) for L in levs]


def correlation_effect(leverage=None, insured=True):
    """P(ruin) at rho=0.0x baseline vs stressed — the '~10×' claim."""
    L = P.TARGET_LEVERAGE if leverage is None else leverage
    base = equity_return_distribution(L, correlation=P.CORRELATION_BASE, insured=insured)
    stress = equity_return_distribution(L, correlation=P.CORRELATION_STRESS, insured=insured)
    mult = (stress["p_ruin"] / base["p_ruin"]) if base["p_ruin"] > 0 else float("inf")
    return {"base": base, "stress": stress, "ruin_multiple": mult}
