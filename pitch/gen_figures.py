#!/usr/bin/env python3
"""
Generate deck-styled Monte-Carlo figures for the Zetlar pitch.

Uses the REAL simulation engine (../simulation/leverage_sim) and only overrides
the matplotlib palette + style so the figures match the deck (transparent bg,
brand colours, light grid). Writes PNGs to pitch/fig/.
"""
import sys
from pathlib import Path

SIM = Path("/Users/felixdu/Documents/dev/swisshacks/simulation")
sys.path.insert(0, str(SIM))

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from leverage_sim import (TowerParams, simulate, summarize, format_summary,
                          sweep_1d, sweep_2d, scenarios)
import leverage_sim.plots as P

# ---- deck palette (override the module-level constants the plots read) ----
P.C_PROFIT = "#0a8f63"   # green  (profit / good)
P.C_LOSS   = "#f0476b"   # gap red (loss)
P.C_ACCENT = "#2f54eb"   # brand blue (ROE / main line)
P.C_NEUTRAL = "#586173"  # ink2
P.C_WARN   = "#e11d48"   # deeper rose (ruin)
P.POLICY_COLORS = {"never": "#f0476b", "ev": "#e8920c", "depth": "#7c5cfc",
                   "always": "#9cb4f0", "oracle": "#0a8f63"}

DECK_RC = {
    "figure.dpi": 130, "savefig.dpi": 200, "savefig.transparent": True,
    "font.size": 13, "font.family": "sans-serif",
    "font.sans-serif": ["Helvetica Neue", "Arial", "Inter", "DejaVu Sans"],
    "axes.grid": True, "axes.axisbelow": True,
    "grid.color": "#e6e8ee", "grid.alpha": 1.0, "grid.linewidth": 1.0,
    "axes.spines.top": False, "axes.spines.right": False,
    "axes.edgecolor": "#c8d0dc", "axes.linewidth": 1.1,
    "axes.labelcolor": "#586173", "axes.titlecolor": "#0c1322",
    "axes.titlesize": 13, "axes.titleweight": "bold",
    "text.color": "#0c1322", "xtick.color": "#586173", "ytick.color": "#586173",
    "figure.facecolor": "none", "axes.facecolor": "none", "legend.frameon": False,
}
def _deck_style():
    plt.rcParams.update(DECK_RC)
P._style = _deck_style   # the figure functions call _style() at the top

OUT = Path("/Users/felixdu/Documents/dev/swisshacks/pitch/fig")
OUT.mkdir(parents=True, exist_ok=True)

def save(fig, name):
    fig.savefig(OUT / name, bbox_inches="tight", transparent=True, pad_inches=0.15)
    plt.close(fig)
    print("  saved", name)

# ---- base scenario, real engine ----
p = scenarios.PRESETS["base"].copy(n_sims=300_000, seed=7)
print("simulating base scenario (300k paths)...")
res = simulate(p)
print(format_summary(summarize(res), title="base scenario"))

print("rendering figures...")
save(P.plot_distribution(res, title="Per-cycle return on equity"), "dist.png")
save(P.plot_convergence(res, title="Monte-Carlo convergence"), "convergence.png")

sw = sweep_1d(p, "ltv", np.linspace(0.6, 1.3, 30), n_sims=80_000)
save(P.plot_sweep_1d(sw, title="Leverage sweep — ROE rises, ruin cliffs"), "ltv_sweep.png")
save(P.plot_frontier(sw, title="Risk–return frontier as leverage varies"), "frontier.png")

save(P.plot_correlation_effect(p, [0.0, 0.05, 0.15, 0.3, 0.5], n_sims=80_000,
                               title="Correlation fattens the tail"), "correlation.png")

sw2 = sweep_2d(p, "ltv", np.linspace(0.6, 1.3, 20),
               "correlation", np.linspace(0.0, 0.4, 15), n_sims=55_000)
save(P.plot_heatmap(sw2, "prob_ruin", as_percent=True,
                    title="P(ruin) over leverage × correlation"), "heatmap_ruin.png")
print("done.")
