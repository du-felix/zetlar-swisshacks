"""
Search the space of decisions we actually control — tower depth (N), leverage
(LTV), advance rate (alpha), the spread we charge, and the cure policy — for the
combination that is "best", under several competing objectives.

Market givens (default rate, recovery, interest, correlation, skin elasticity)
come from the scenario and are held fixed; we optimise only the levers we choose.

Three objectives are reported side by side because "best" is not unique:
  * roe_capped     — maximise mean ROE subject to P(ruin) <= cap   (a risk budget)
  * risk_adjusted  — maximise mean ROE / |CVaR95|                  (STARR ratio)
  * profit         — maximise mean profit                         (raw wealth)

Everything is driven by `evaluate_grid`, which fans the cure policies out over a
single set of default draws per geometry (cheap), so the full grid is affordable.
"""

from __future__ import annotations

import itertools
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Sequence

import numpy as np

from .model import TowerParams, simulate_all_policies, CURE_POLICIES
from .metrics import summarize, Summary

# Decision variables we optimise over (everything else is a market given).
DECISION_AXES_DEFAULT: Dict[str, Sequence] = {
    "n_rungs": list(range(1, 10)),
    "ltv": list(np.round(np.linspace(0.50, 1.05, 12), 4)),
    "advance_rate": list(np.round(np.linspace(0.60, 1.00, 9), 4)),
    "spread_base": list(np.round(np.linspace(0.010, 0.045, 8), 4)),
}
QUICK_AXES: Dict[str, Sequence] = {
    "n_rungs": [1, 2, 3, 4, 5, 6, 8],
    "ltv": list(np.round(np.linspace(0.55, 1.05, 8), 4)),
    "advance_rate": list(np.round(np.linspace(0.65, 1.00, 6), 4)),
    "spread_base": list(np.round(np.linspace(0.015, 0.045, 5), 4)),
}


# A configuration is only "actionable" if it keeps a meaningful equity base.
# Past this leverage the equity vanishes and ROE explodes on a near-zero
# denominator (the self-funding regime) — real but not a strategy you can run.
MAX_LEVERAGE = 20.0
MIN_EQUITY_FRAC = 1.0 / MAX_LEVERAGE      # E0 must be >= 5% of notional


@dataclass
class Record:
    """One evaluated configuration (a point in the decision space)."""
    decisions: Dict[str, float]      # n_rungs, ltv, advance_rate, spread_base, cure_policy
    summary: Summary

    @property
    def e0(self) -> float:
        return self.summary.e0

    @property
    def feasible(self) -> bool:
        s = self.summary
        return (s.e0 > MIN_EQUITY_FRAC * s.notional
                and s.mean_equity_committed > MIN_EQUITY_FRAC * s.notional
                and not s.e0_nonpositive)


# --------------------------------------------------------------------------- #
#  Grid evaluation
# --------------------------------------------------------------------------- #
def evaluate_grid(
    base: TowerParams,
    axes: Dict[str, Sequence] = None,
    policies: Sequence[str] = CURE_POLICIES,
    n_sims: int = 40_000,
    ruin_frac: float = 1.0,
    progress: Callable[[int, int], None] | None = None,
) -> List[Record]:
    """Evaluate the cartesian product of `axes` (× cure policies) under `base`."""
    axes = axes or DECISION_AXES_DEFAULT
    geom_keys = [k for k in axes]                       # non-policy decision keys
    combos = list(itertools.product(*[axes[k] for k in geom_keys]))
    records: List[Record] = []
    for i, combo in enumerate(combos):
        changes = {k: (int(v) if k == "n_rungs" else float(v))
                   for k, v in zip(geom_keys, combo)}
        changes["n_sims"] = n_sims
        p = base.copy(**changes)
        results = simulate_all_policies(p, policies=policies)
        for pol, res in results.items():
            s = summarize(res, ruin_frac=ruin_frac)
            dec = {k: changes[k] for k in geom_keys}
            dec["cure_policy"] = pol
            records.append(Record(decisions=dec, summary=s))
        if progress:
            progress(i + 1, len(combos))
    return records


# --------------------------------------------------------------------------- #
#  Objectives
# --------------------------------------------------------------------------- #
def score_roe_capped(rec: Record, ruin_cap: float = 0.01) -> float:
    s = rec.summary
    if not rec.feasible or s.prob_ruin > ruin_cap or not np.isfinite(s.mean_roe):
        return -np.inf
    return s.mean_roe


def score_risk_adjusted(rec: Record) -> float:
    s = rec.summary
    if not rec.feasible or s.cvar95 >= 0 or not np.isfinite(s.mean_roe):
        return -np.inf
    return s.mean_roe / abs(s.cvar95)


def score_profit(rec: Record) -> float:
    # require an actionable equity base so we don't reward the self-funding
    # (≈infinite-leverage) corner where "profit on zero equity" is meaningless.
    if not rec.feasible or not np.isfinite(rec.summary.mean_profit):
        return -np.inf
    return rec.summary.mean_profit


OBJECTIVES: Dict[str, Callable[[Record], float]] = {
    "roe_capped": score_roe_capped,
    "risk_adjusted": score_risk_adjusted,
    "profit": score_profit,
}
OBJECTIVE_LABELS = {
    "roe_capped": "max mean ROE  s.t. P(ruin) ≤ cap",
    "risk_adjusted": "max risk-adjusted  mean ROE / |CVaR95|",
    "profit": "max mean profit (wealth)",
}


def _scored(records, objective, **kw):
    fn = OBJECTIVES[objective]
    return [(fn(r, **kw) if kw else fn(r), r) for r in records]


def best(records: List[Record], objective: str, **kw) -> Record | None:
    scored = [(sc, r) for sc, r in _scored(records, objective, **kw) if sc > -np.inf]
    return max(scored, key=lambda t: t[0])[1] if scored else None


def top_k(records: List[Record], objective: str, k: int = 10, **kw) -> List[Record]:
    scored = [(sc, r) for sc, r in _scored(records, objective, **kw) if sc > -np.inf]
    scored.sort(key=lambda t: t[0], reverse=True)
    return [r for _, r in scored[:k]]


def conditional_optimum(
    records: List[Record], fix: str, objective: str, **kw
) -> Dict[float, Record]:
    """For each distinct value of `fix`, the best record over all other axes."""
    out: Dict[float, Record] = {}
    buckets: Dict[float, List[Record]] = {}
    for r in records:
        buckets.setdefault(r.decisions[fix], []).append(r)
    for val, recs in buckets.items():
        b = best(recs, objective, **kw)
        if b is not None:
            out[val] = b
    return dict(sorted(out.items()))


def cell_optimum(
    records: List[Record], x: str, y: str, objective: str, **kw
):
    """Best objective value on each (x, y) cell, maximised over the other axes.

    Returns (xvals, yvals, grid) with grid[iy, ix] the best score (NaN if none
    feasible)."""
    xvals = sorted({r.decisions[x] for r in records})
    yvals = sorted({r.decisions[y] for r in records})
    xi = {v: i for i, v in enumerate(xvals)}
    yi = {v: i for i, v in enumerate(yvals)}
    grid = np.full((len(yvals), len(xvals)), -np.inf)
    fn = OBJECTIVES[objective]
    for r in records:
        sc = fn(r, **kw) if kw else fn(r)
        if sc > grid[yi[r.decisions[y]], xi[r.decisions[x]]]:
            grid[yi[r.decisions[y]], xi[r.decisions[x]]] = sc
    grid[~np.isfinite(grid)] = np.nan
    return np.array(xvals), np.array(yvals), grid


def pareto_front(records: List[Record]) -> List[Record]:
    """Non-dominated set on (low tail risk |CVaR95|, high mean ROE)."""
    pts = [r for r in records if r.feasible and np.isfinite(r.summary.mean_roe)
           and r.summary.cvar95 < 0]
    front = []
    for r in pts:
        risk_r, ret_r = -r.summary.cvar95, r.summary.mean_roe
        dominated = any(
            (-o.summary.cvar95 <= risk_r and o.summary.mean_roe >= ret_r)
            and (-o.summary.cvar95 < risk_r or o.summary.mean_roe > ret_r)
            for o in pts
        )
        if not dominated:
            front.append(r)
    front.sort(key=lambda r: -r.summary.cvar95)
    return front


# --------------------------------------------------------------------------- #
#  Reporting
# --------------------------------------------------------------------------- #
def format_record(r: Record) -> str:
    d = r.decisions
    s = r.summary
    roe = "n/a" if not np.isfinite(s.mean_roe) else f"{s.mean_roe*100:6.2f}%"
    return (
        f"N={d['n_rungs']:>2}  ltv={d['ltv']:.3f}  advance={d['advance_rate']:.3f}  "
        f"spread={d['spread_base']*100:.2f}%  cure={d['cure_policy']:<6}  |  "
        f"ROE {roe}  profit {s.mean_profit:7.2f}  "
        f"CVaR95 {s.cvar95*100:6.1f}%  ruin {s.prob_ruin*100:5.2f}%  "
        f"lev x{s.leverage_multiple:5.2f}"
    )


def report_optima(records: List[Record], ruin_cap: float = 0.01) -> str:
    lines = []
    for obj in ("roe_capped", "risk_adjusted", "profit"):
        kw = {"ruin_cap": ruin_cap} if obj == "roe_capped" else {}
        b = best(records, obj, **kw)
        lines.append(f"▸ {OBJECTIVE_LABELS[obj]}")
        lines.append(f"    {format_record(b) if b else 'no feasible configuration'}")
    return "\n".join(lines)
