"""
Parameter sweeps: run the engine across a grid of one or two parameters and
collect summary statistics. Each sweep returns plain numpy arrays so the
plotting layer stays decoupled from the engine.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Dict, List, Sequence

import numpy as np

from .model import TowerParams, simulate
from .metrics import summarize, Summary

# A small set of summary fields we sweep over and plot.
SWEEP_FIELDS = (
    "mean_roe",
    "median_roe",
    "std_roe",
    "prob_loss",
    "prob_ruin",
    "prob_break",
    "var95",
    "cvar95",
    "cvar99",
    "mean_return_on_notional",
    "leverage_multiple",
    "mean_equity_committed",
    "return_over_cvar95",
    "e0",
)


@dataclass
class Sweep1D:
    param: str
    values: np.ndarray
    fields: Dict[str, np.ndarray]
    base: TowerParams

    def __getitem__(self, field: str) -> np.ndarray:
        return self.fields[field]


@dataclass
class Sweep2D:
    param_x: str
    param_y: str
    values_x: np.ndarray
    values_y: np.ndarray
    fields: Dict[str, np.ndarray]      # each is (len(y), len(x))
    base: TowerParams

    def __getitem__(self, field: str) -> np.ndarray:
        return self.fields[field]


def _summ_to_row(s: Summary) -> Dict[str, float]:
    d = s.as_dict()
    return {f: d[f] for f in SWEEP_FIELDS}


def sweep_1d(
    base: TowerParams,
    param: str,
    values: Sequence[float],
    n_sims: int | None = None,
    ruin_frac: float = 1.0,
    progress: Callable[[int, int], None] | None = None,
) -> Sweep1D:
    """Vary a single parameter, holding everything else at `base`."""
    values = np.asarray(values, dtype=float)
    rows: List[Dict[str, float]] = []
    for i, v in enumerate(values):
        changes = {param: float(v)}
        if n_sims is not None:
            changes["n_sims"] = n_sims
        p = base.copy(**changes)
        res = simulate(p)
        rows.append(_summ_to_row(summarize(res, ruin_frac=ruin_frac)))
        if progress:
            progress(i + 1, len(values))
    fields = {f: np.array([r[f] for r in rows]) for f in SWEEP_FIELDS}
    return Sweep1D(param=param, values=values, fields=fields, base=base)


def sweep_2d(
    base: TowerParams,
    param_x: str,
    values_x: Sequence[float],
    param_y: str,
    values_y: Sequence[float],
    n_sims: int | None = None,
    ruin_frac: float = 1.0,
    progress: Callable[[int, int], None] | None = None,
) -> Sweep2D:
    """Vary two parameters on a grid (rows = y, cols = x)."""
    values_x = np.asarray(values_x, dtype=float)
    values_y = np.asarray(values_y, dtype=float)
    grids = {f: np.full((len(values_y), len(values_x)), np.nan) for f in SWEEP_FIELDS}
    total = len(values_x) * len(values_y)
    done = 0
    for iy, vy in enumerate(values_y):
        for ix, vx in enumerate(values_x):
            changes = {param_x: float(vx), param_y: float(vy)}
            if n_sims is not None:
                changes["n_sims"] = n_sims
            p = base.copy(**changes)
            row = _summ_to_row(summarize(simulate(p), ruin_frac=ruin_frac))
            for f in SWEEP_FIELDS:
                grids[f][iy, ix] = row[f]
            done += 1
            if progress:
                progress(done, total)
    return Sweep2D(
        param_x=param_x,
        param_y=param_y,
        values_x=values_x,
        values_y=values_y,
        fields=grids,
        base=base,
    )


def compare_policies(
    base: TowerParams,
    policies: Sequence[str] = ("never", "ev", "depth", "always", "oracle"),
    n_sims: int | None = None,
    ruin_frac: float = 1.0,
) -> Dict[str, "PolicyResult"]:
    """Run the same scenario under several cure policies for direct comparison."""
    out: Dict[str, PolicyResult] = {}
    for pol in policies:
        changes = {"cure_policy": pol}
        if n_sims is not None:
            changes["n_sims"] = n_sims
        res = simulate(base.copy(**changes))
        out[pol] = PolicyResult(
            policy=pol,
            roe=res.roe,
            summary=summarize(res, ruin_frac=ruin_frac),
        )
    return out


@dataclass
class PolicyResult:
    policy: str
    roe: np.ndarray
    summary: Summary
