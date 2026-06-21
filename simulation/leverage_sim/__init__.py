"""
leverage_sim — Monte-Carlo model of a leveraged invoice-factoring tower.

Quick start
-----------
    from leverage_sim import TowerParams, simulate, summarize, format_summary
    res = simulate(TowerParams(n_rungs=5, ltv=0.95, n_sims=300_000))
    print(format_summary(summarize(res)))
"""

from .model import (
    TowerParams,
    Tower,
    Result,
    build_tower,
    simulate,
    simulate_all_policies,
    simulate_defaults,
    break_index,
    CURE_POLICIES,
)
from .metrics import summarize, format_summary, var_cvar, Summary
from .sweeps import sweep_1d, sweep_2d, compare_policies, Sweep1D, Sweep2D, PolicyResult
from . import scenarios
from . import optimize

__all__ = [
    "TowerParams",
    "Tower",
    "Result",
    "build_tower",
    "simulate",
    "simulate_all_policies",
    "simulate_defaults",
    "break_index",
    "CURE_POLICIES",
    "summarize",
    "format_summary",
    "var_cvar",
    "Summary",
    "sweep_1d",
    "sweep_2d",
    "compare_policies",
    "Sweep1D",
    "Sweep2D",
    "PolicyResult",
    "scenarios",
    "optimize",
]
