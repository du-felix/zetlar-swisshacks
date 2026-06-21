"""
Risk / return statistics computed from a :class:`~leverage_sim.model.Result`.

Headline metric is **return on equity committed** (the leverage-amplified
number), reported alongside loss probability and the left-tail risk measures
that actually matter for a stacked-leverage book: Value-at-Risk and the
Conditional VaR / Expected Shortfall, plus an explicit probability of ruin.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict

import numpy as np

from .model import Result


def var_cvar(x: np.ndarray, alpha: float = 0.95) -> tuple[float, float]:
    """Left-tail Value-at-Risk and Conditional VaR (Expected Shortfall).

    Returns are signed (losses negative). VaR_alpha is the (1-alpha) quantile of
    the return distribution; CVaR_alpha is the mean of the worst (1-alpha)
    fraction of scenarios.

    CVaR is computed as the mean of the smallest ``ceil((1-alpha)*N)`` returns
    rather than ``mean(x[x <= VaR])``. The latter is wrong when the distribution
    has an atom at the quantile (here: the deterministic no-default outcome
    holds most of the mass), because ``x <= VaR`` then sweeps in the whole atom
    and CVaR degenerates to the mean. The order-statistic estimator takes
    exactly the tail fraction and handles atoms correctly.
    """
    x = x[np.isfinite(x)]
    if x.size == 0:
        return float("nan"), float("nan")
    var = float(np.quantile(x, 1.0 - alpha))
    k = max(1, int(np.ceil((1.0 - alpha) * x.size)))
    worst = np.partition(x, k - 1)[:k]      # k smallest returns
    return var, float(worst.mean())


def mc_stderr(x: np.ndarray) -> float:
    """Monte-Carlo standard error of the mean."""
    x = x[np.isfinite(x)]
    if x.size == 0:
        return float("nan")
    return float(x.std(ddof=1) / np.sqrt(x.size))


@dataclass
class Summary:
    n_sims: int
    # equity-return distribution
    mean_roe: float
    median_roe: float
    std_roe: float
    roe_stderr: float
    # absolute profit
    mean_profit: float
    median_profit: float
    # downside
    prob_loss: float
    prob_ruin: float            # P(lose >= ruin_frac of committed equity)
    ruin_frac: float
    var95: float
    cvar95: float
    var99: float
    cvar99: float
    # leverage / structure
    mean_return_on_notional: float
    e0: float
    notional: float
    mean_equity_committed: float
    leverage_multiple: float    # notional / equity_committed
    prob_break: float           # P(chain severed)
    mean_defaults: float
    mean_cure_injection: float
    # risk-adjusted
    return_over_cvar95: float   # mean_roe / |cvar95|  (a Stutzer/STARR-style ratio)
    e0_nonpositive: bool

    def as_dict(self) -> Dict[str, float]:
        return self.__dict__.copy()


def summarize(res: Result, ruin_frac: float = 1.0, metric: str = "roe") -> Summary:
    """Collapse a Monte-Carlo result into a :class:`Summary`.

    `ruin_frac` defines ruin as losing at least that fraction of committed
    equity (1.0 = total wipe-out of equity). `metric` selects the return series
    used for the headline distribution ('roe' or 'return_on_notional').
    """
    roe = res.roe
    finite = np.isfinite(roe)
    roe_f = roe[finite]
    series = roe_f if metric == "roe" else res.return_on_notional

    var95, cvar95 = var_cvar(series, 0.95)
    var99, cvar99 = var_cvar(series, 0.99)

    prob_loss = float((res.profit < 0).mean())
    # ruin: lose >= ruin_frac of the equity you put in
    ruin_hits = res.profit <= -ruin_frac * res.equity_committed
    prob_ruin = float(ruin_hits.mean())

    mean_roe = float(roe_f.mean()) if roe_f.size else float("nan")
    eq = res.equity_committed
    lev = float(res.tower.notional / eq.mean()) if eq.mean() > 1e-9 else float("inf")

    return Summary(
        n_sims=res.params.n_sims,
        mean_roe=mean_roe,
        median_roe=float(np.median(roe_f)) if roe_f.size else float("nan"),
        std_roe=float(roe_f.std(ddof=1)) if roe_f.size > 1 else float("nan"),
        roe_stderr=mc_stderr(roe_f),
        mean_profit=float(res.profit.mean()),
        median_profit=float(np.median(res.profit)),
        prob_loss=prob_loss,
        prob_ruin=prob_ruin,
        ruin_frac=ruin_frac,
        var95=var95,
        cvar95=cvar95,
        var99=var99,
        cvar99=cvar99,
        mean_return_on_notional=float(res.return_on_notional.mean()),
        e0=float(res.tower.e0),
        notional=float(res.tower.notional),
        mean_equity_committed=float(eq.mean()),
        leverage_multiple=lev,
        prob_break=float(res.broke.mean()),
        mean_defaults=float(res.n_defaults.mean()),
        mean_cure_injection=float(res.cure_injection.mean()),
        return_over_cvar95=(mean_roe / abs(cvar95)) if cvar95 < 0 else float("inf"),
        e0_nonpositive=res.e0_nonpositive,
    )


def format_summary(s: Summary, title: str = "") -> str:
    """Human-readable one-block report."""
    pct = lambda v: f"{v * 100:7.3f}%"
    lines = []
    if title:
        lines += [title, "=" * len(title)]
    warn = "  ⚠ self-funding (E0<=0): ROE undefined, read profit/notional" if s.e0_nonpositive else ""
    lines += [
        f"scenarios            {s.n_sims:,}{warn}",
        f"E0 (equity outlay)   {s.e0:11.2f}     leverage x{s.leverage_multiple:6.2f}",
        f"mean equity put in   {s.mean_equity_committed:11.2f}",
        "",
        f"mean ROE             {pct(s.mean_roe)}   (± {pct(s.roe_stderr)} MC s.e.)",
        f"median ROE           {pct(s.median_roe)}",
        f"std  ROE             {pct(s.std_roe)}",
        f"mean profit          {s.mean_profit:11.2f}",
        f"return on notional   {pct(s.mean_return_on_notional)}",
        "",
        f"P(loss)              {pct(s.prob_loss)}",
        f"P(ruin >= {s.ruin_frac:.0%} eq)    {pct(s.prob_ruin)}",
        f"P(chain breaks)      {pct(s.prob_break)}",
        f"VaR 95 / CVaR 95     {pct(s.var95)} / {pct(s.cvar95)}",
        f"VaR 99 / CVaR 99     {pct(s.var99)} / {pct(s.cvar99)}",
        f"mean ROE / |CVaR95|  {s.return_over_cvar95:7.3f}",
        f"mean # defaults      {s.mean_defaults:7.3f}",
        f"mean cure injection  {s.mean_cure_injection:11.2f}",
    ]
    return "\n".join(lines)
