"""
Matplotlib figures for the leveraged-tower study.

Every function takes already-computed data (a Result, a Sweep, a policy dict)
and returns a Figure, so the engine and the visuals stay decoupled. Colours and
styling are centralised in `_style()`.
"""

from __future__ import annotations

from typing import Dict, Optional, Sequence

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import PercentFormatter

from .model import Result, simulate, TowerParams, build_tower, simulate_defaults
from .metrics import summarize, var_cvar
from .sweeps import Sweep1D, Sweep2D, PolicyResult

# ---- palette -------------------------------------------------------------- #
C_PROFIT = "#1b7837"
C_LOSS = "#b2182b"
C_ACCENT = "#2166ac"
C_NEUTRAL = "#4d4d4d"
C_WARN = "#d73027"
POLICY_COLORS = {
    "never": "#b2182b",
    "ev": "#ef8a62",
    "depth": "#998ec3",
    "always": "#67a9cf",
    "oracle": "#1b7837",
}


def _style() -> None:
    plt.rcParams.update(
        {
            "figure.dpi": 120,
            "savefig.dpi": 150,
            "font.size": 10,
            "axes.grid": True,
            "axes.axisbelow": True,
            "grid.alpha": 0.25,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "figure.facecolor": "white",
            "axes.facecolor": "white",
        }
    )


def _clip_view(x: np.ndarray, lo: float = 0.005, hi: float = 0.995) -> tuple[float, float]:
    x = x[np.isfinite(x)]
    return float(np.quantile(x, lo)), float(np.quantile(x, hi))


# --------------------------------------------------------------------------- #
#  1. ROE distribution for a single scenario
# --------------------------------------------------------------------------- #
def plot_distribution(res: Result, title: str = "", bins: int = 120):
    """Two panels: a log-scale histogram (the distribution is a discrete mix of
    a large no-default atom plus a heavy loss tail) and the loss-side ECDF, which
    reads tail risk directly."""
    _style()
    roe = res.roe[np.isfinite(res.roe)]
    s = summarize(res)
    fig, (ax, axc) = plt.subplots(1, 2, figsize=(13, 5),
                                  gridspec_kw={"width_ratios": [1.5, 1]})

    lo = max(-1.0, float(np.quantile(roe, 0.0005)))
    hi = float(np.quantile(roe, 0.9999))
    edges = np.linspace(lo, hi, bins + 1)
    counts, _, patches = ax.hist(roe, bins=edges, color=C_ACCENT, alpha=0.6, edgecolor="none")
    for patch, left in zip(patches, edges[:-1]):
        if left < 0:
            patch.set_facecolor(C_LOSS)
    ax.set_yscale("log")

    markers = [
        (0.0, C_NEUTRAL, ":", "break-even"),
        (s.mean_roe, C_PROFIT, "--", f"mean {s.mean_roe*100:.2f}%"),
        (s.median_roe, "#1a9850", "-.", f"median {s.median_roe*100:.2f}%"),
        (s.cvar95, "#7b3294", "--", f"CVaR95 {s.cvar95*100:.2f}%"),
        (s.cvar99, C_WARN, "--", f"CVaR99 {s.cvar99*100:.2f}%"),
    ]
    ytop = ax.get_ylim()[1]
    for i, (x, c, ls, lab) in enumerate(markers):
        if np.isfinite(x) and lo <= x <= hi:
            ax.axvline(x, color=c, lw=1.5, ls=ls)
            ax.text(x, ytop * (0.6 ** (i % 2)), f" {lab}", color=c, rotation=90,
                    va="top", ha="left", fontsize=7.5)
    ax.xaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel("Return on equity committed (per cycle)")
    ax.set_ylabel("scenarios (log scale)")
    ax.set_title("ROE distribution — discrete atom + loss tail")

    # loss-side ECDF: P(ROE <= x) zoomed on the downside
    xs = np.sort(roe)
    cdf = np.arange(1, xs.size + 1) / xs.size
    axc.plot(xs, cdf, color=C_ACCENT, lw=1.8)
    axc.fill_between(xs, 0, cdf, where=(xs < 0), color=C_LOSS, alpha=0.25)
    axc.axvline(0, color=C_NEUTRAL, lw=1, ls=":")
    axc.axhline(s.prob_loss, color=C_LOSS, lw=1, ls="--")
    axc.text(lo, s.prob_loss, f" P(loss)={s.prob_loss*100:.2f}%", color=C_LOSS,
             va="bottom", fontsize=8)
    axc.set_xlim(lo, min(hi, s.median_roe * 1.5 if s.median_roe > 0 else hi))
    axc.set_ylim(0, max(0.12, s.prob_loss * 2.2))
    axc.xaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axc.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axc.set_xlabel("ROE")
    axc.set_ylabel("P(ROE ≤ x)")
    axc.set_title("downside CDF (tail zoom)")

    sub = (f"P(loss) {s.prob_loss*100:.2f}%   P(ruin) {s.prob_ruin*100:.2f}%   "
           f"P(break) {s.prob_break*100:.2f}%   leverage x{s.leverage_multiple:.2f}   "
           f"mean/|CVaR95| {s.return_over_cvar95:.2f}")
    fig.suptitle((title or "ROE distribution") + "\n" + sub, fontsize=11)
    if res.e0_nonpositive:
        ax.text(0.99, 0.02, "self-funding regime (E0<=0): ROE on tiny equity, read with care",
                transform=ax.transAxes, ha="right", va="bottom", color=C_WARN, fontsize=8)
    fig.tight_layout(rect=(0, 0, 1, 0.94))
    return fig


# --------------------------------------------------------------------------- #
#  2. Cure-policy comparison
# --------------------------------------------------------------------------- #
def plot_policy_comparison(policies: Dict[str, PolicyResult], title: str = ""):
    _style()
    order = [p for p in ("never", "ev", "depth", "always", "oracle") if p in policies]
    fig, (axv, axb) = plt.subplots(1, 2, figsize=(13, 5.2),
                                   gridspec_kw={"width_ratios": [1.4, 1]})

    data = [policies[p].roe[np.isfinite(policies[p].roe)] for p in order]
    # common view window
    allv = np.concatenate(data)
    lo, hi = _clip_view(allv, 0.01, 0.99)
    data_v = [d[(d >= lo) & (d <= hi)] for d in data]
    parts = axv.violinplot(data_v, showmeans=True, showextrema=False)
    for i, body in enumerate(parts["bodies"]):
        body.set_facecolor(POLICY_COLORS.get(order[i], C_ACCENT))
        body.set_alpha(0.6)
    parts["cmeans"].set_color(C_NEUTRAL)
    axv.axhline(0, color=C_NEUTRAL, lw=1, ls=":")
    axv.set_xticks(range(1, len(order) + 1))
    axv.set_xticklabels(order)
    axv.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axv.set_ylabel("Return on equity committed")
    axv.set_title("ROE distribution by cure policy")

    # bar: MEAN PROFIT (currency) - the objective the oracle provably maximises.
    # (Mean ROE can invert here: in loss states the oracle walks away and commits
    #  less equity, so a smaller base amplifies the % loss even though it loses
    #  less money. Profit is the unambiguous wealth objective.)
    profit = [policies[p].summary.mean_profit for p in order]
    roe = [policies[p].summary.mean_roe for p in order]
    ruin = [policies[p].summary.prob_ruin for p in order]
    cvar = [policies[p].summary.cvar95 for p in order]
    x = np.arange(len(order))
    axb.bar(x, profit, color=[POLICY_COLORS.get(p, C_ACCENT) for p in order], alpha=0.85)
    best = int(np.argmax(profit))
    axb.bar(x[best], profit[best], facecolor="none", edgecolor=C_PROFIT, lw=2.2, zorder=3)
    for xi, m, ro, rn, cv in zip(x, profit, roe, ruin, cvar):
        axb.text(xi, m, f"{m:.2f}", ha="center",
                 va="bottom" if m >= 0 else "top", fontsize=8, fontweight="bold")
        axb.text(xi, 0, f"ROE {ro*100:.2f}%\nCVaR95 {cv*100:.0f}%\nruin {rn*100:.2f}%",
                 ha="center", va="top", fontsize=7, color=C_LOSS)
    axb.axhline(0, color=C_NEUTRAL, lw=1)
    axb.set_xticks(x)
    axb.set_xticklabels(order)
    axb.set_ylabel("mean profit (currency)")
    axb.set_title("mean profit  (oracle-optimal; ROE/tail annotated)")

    fig.suptitle(title or "Cure-policy comparison — when to 'buy the invoice outright'",
                 fontsize=12)
    fig.tight_layout(rect=(0, 0, 1, 0.96))
    return fig


# --------------------------------------------------------------------------- #
#  3. 1-D sweep (e.g. LTV): mean ROE + tail/ruin on a twin axis
# --------------------------------------------------------------------------- #
def plot_sweep_1d(sw: Sweep1D, title: str = "",
                  left: str = "mean_roe", right: str = "prob_ruin"):
    _style()
    fig, ax = plt.subplots(figsize=(9.5, 5.2))
    x = sw.values
    handles = []

    # Identify the "self-funding" region where planned equity E0 collapses to
    # (or below) zero — there ROE is on a vanishing base and explodes; we keep
    # those points but neither scale the axis nor pick the optimum from them.
    e0 = sw["e0"]
    e0_max = np.nanmax(e0)
    stable = e0 > max(0.25 * e0_max, 1e-9)     # sane-leverage region
    thin = (e0 > 1e-9) & (~stable)             # thin-equity caution band
    self_funding = e0 <= 1e-9

    handles += ax.plot(x, sw[left], color=C_ACCENT, lw=2, marker="o", ms=3, label=left)
    if left in ("mean_roe", "median_roe", "cvar95", "var95"):
        ax.fill_between(x, np.minimum(sw["cvar95"], sw[left]), sw[left],
                        color=C_ACCENT, alpha=0.08)
        handles += ax.plot(x, sw["cvar95"], color="#7b3294", lw=1.3, ls="--", label="CVaR95")
    ax.axhline(0, color=C_NEUTRAL, lw=1, ls=":", label="_nolegend_")
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel(sw.param)
    ax.set_ylabel("return (ROE / CVaR95)", color=C_ACCENT)
    ax.tick_params(axis="y", labelcolor=C_ACCENT)

    # scale the return axis to the stable region only
    stack = np.concatenate([sw[left][stable], sw["cvar95"][stable]])
    stack = stack[np.isfinite(stack)]
    if stack.size:
        pad = 0.1 * (stack.max() - stack.min() + 1e-9)
        ax.set_ylim(stack.min() - pad, stack.max() + pad)

    # shade the thin-equity caution band and the self-funding regime
    if thin.any():
        ax.axvspan(x[thin].min(), x[thin].max(), color="#fdae61", alpha=0.10)
    if self_funding.any():
        xsf = x[self_funding]
        ax.axvspan(xsf.min(), x.max(), color=C_WARN, alpha=0.08)
        ax.text(xsf.min(), ax.get_ylim()[1], " self-funding\n (E0≤0, ROE→∞)",
                color=C_WARN, fontsize=7.5, va="top", ha="left")

    ax2 = ax.twinx()
    ax2.grid(False)
    handles += ax2.plot(x, sw[right], color=C_WARN, lw=2, marker="s", ms=3, label=right)
    handles += ax2.plot(x, sw["prob_break"], color="#ef8a62", lw=1.3, ls="--", label="P(break)")
    ax2.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax2.set_ylabel("probability (ruin / break)", color=C_WARN)
    ax2.tick_params(axis="y", labelcolor=C_WARN)
    ax2.set_ylim(bottom=0)

    # risk-adjusted sweet spot, restricted to the stable regime
    rac = np.where(stable & np.isfinite(sw["return_over_cvar95"]),
                   sw["return_over_cvar95"], -np.inf)
    if np.isfinite(rac).any() and rac.max() > -np.inf:
        best = int(np.argmax(rac))
        ax.axvline(x[best], color=C_PROFIT, lw=1.2, ls="-.", alpha=0.8, label="_nolegend_")
        ax.text(x[best], ax.get_ylim()[1], f" risk-adj. peak\n {sw.param}={x[best]:.3g}",
                color=C_PROFIT, fontsize=8, va="top")

    ax.legend(handles, [h.get_label() for h in handles],
              loc="upper left", fontsize=8, framealpha=0.9)
    ax.set_title(title or f"Sweep over {sw.param}", fontsize=11)
    fig.tight_layout()
    return fig


# --------------------------------------------------------------------------- #
#  4. 2-D heatmap
# --------------------------------------------------------------------------- #
def plot_heatmap(sw: Sweep2D, field: str = "mean_roe", title: str = "",
                 as_percent: bool = True, cmap: str = "RdYlGn"):
    _style()
    grid = sw[field].copy()
    fig, ax = plt.subplots(figsize=(8.5, 6))
    disp = grid * 100 if as_percent else grid
    center0 = field in ("mean_roe", "median_roe", "cvar95", "var95",
                        "mean_return_on_notional", "e0")
    finite = disp[np.isfinite(disp)]
    if center0:
        # robust scale: clip at the 92nd pct of |value| so a thin-equity ROE
        # blow-up in one corner doesn't wash out the gradient everywhere else.
        vmax = float(np.nanpercentile(np.abs(finite), 92)) if finite.size else 1.0
        vmax = max(vmax, 1e-6)
        im = ax.imshow(disp, origin="lower", aspect="auto", cmap=cmap,
                       vmin=-vmax, vmax=vmax)
        im.cmap.set_bad("#dddddd")        # NaN (self-funding) shown grey
    else:
        vmax = float(np.nanpercentile(finite, 95)) if finite.size else 1.0
        im = ax.imshow(disp, origin="lower", aspect="auto", cmap="magma_r",
                       vmin=0, vmax=max(vmax, 1e-6))
        im.cmap.set_bad("#dddddd")

    ax.set_xticks(range(len(sw.values_x)))
    ax.set_xticklabels([f"{v:.3g}" for v in sw.values_x], rotation=45, ha="right", fontsize=7)
    ax.set_yticks(range(len(sw.values_y)))
    ax.set_yticklabels([f"{v:.3g}" for v in sw.values_y], fontsize=7)
    ax.set_xlabel(sw.param_x)
    ax.set_ylabel(sw.param_y)
    cb = fig.colorbar(im, ax=ax, extend="both" if center0 else "max")
    cb.set_label(field + (" (%)" if as_percent else "") + "  [grey = self-funding/NaN]")

    # annotate if the grid is small enough to read
    if grid.size <= 240:
        for iy in range(grid.shape[0]):
            for ix in range(grid.shape[1]):
                v = disp[iy, ix]
                if np.isfinite(v):
                    ax.text(ix, iy, f"{v:.1f}", ha="center", va="center",
                            fontsize=6, color="black")
    ax.set_title(title or f"{field} over ({sw.param_x}, {sw.param_y})", fontsize=11)
    fig.tight_layout()
    return fig


# --------------------------------------------------------------------------- #
#  5. Correlation effect on the tail
# --------------------------------------------------------------------------- #
def plot_correlation_effect(base: TowerParams, rhos: Sequence[float],
                            n_sims: Optional[int] = None, title: str = ""):
    _style()
    fig, (axd, axt) = plt.subplots(1, 2, figsize=(13, 5.2))
    cmap = plt.cm.viridis(np.linspace(0, 0.9, len(rhos)))
    means, cvars, ruins, worst = [], [], [], []
    for rho, col in zip(rhos, cmap):
        changes = {"correlation": float(rho)}
        if n_sims:
            changes["n_sims"] = n_sims
        res = simulate(base.copy(**changes))
        s = summarize(res)
        roe = np.sort(res.roe[np.isfinite(res.roe)])
        cdf = np.arange(1, roe.size + 1) / roe.size
        axd.plot(roe, cdf, color=col, lw=1.6, label=f"ρ={rho:.2f}")
        means.append(s.mean_roe); cvars.append(s.cvar95)
        ruins.append(s.prob_ruin); worst.append(float(np.quantile(roe, 0.002)))
    axd.axvline(0, color=C_NEUTRAL, lw=1, ls=":")
    axd.set_xlim(min(worst) * 1.05, 0.02)
    axd.set_ylim(0, max(0.08, max(ruins) * 4 + 0.02))
    axd.xaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axd.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axd.set_xlabel("ROE"); axd.set_ylabel("P(ROE ≤ x)")
    axd.legend(fontsize=8, title="same marginals,\nrising co-movement", title_fontsize=7)
    axd.set_title("downside CDF — tail fattens with correlation")

    rhos = np.asarray(rhos, dtype=float)
    h = []
    h += axt.plot(rhos, means, color=C_PROFIT, marker="o", lw=2, label="mean ROE")
    h += axt.plot(rhos, cvars, color="#7b3294", marker="s", lw=2, label="CVaR95")
    axt.axhline(0, color=C_NEUTRAL, lw=1, ls=":", label="_nolegend_")
    axt.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axt.set_xlabel("asset correlation ρ"); axt.set_ylabel("return")
    axt2 = axt.twinx(); axt2.grid(False)
    h += axt2.plot(rhos, ruins, color=C_WARN, marker="^", lw=2, label="P(ruin)")
    axt2.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axt2.set_ylabel("P(ruin)", color=C_WARN); axt2.tick_params(axis="y", labelcolor=C_WARN)
    axt2.set_ylim(bottom=0)
    axt.legend(h, [l.get_label() for l in h], fontsize=8, loc="center left")
    axt.set_title("mean unchanged, ruin multiplies as correlation rises")
    fig.suptitle(title or "Systemic correlation fattens the loss tail", fontsize=12)
    fig.tight_layout(rect=(0, 0, 1, 0.95))
    return fig


# --------------------------------------------------------------------------- #
#  6. Risk-return frontier from a 1-D sweep
# --------------------------------------------------------------------------- #
def plot_frontier(sw: Sweep1D, title: str = ""):
    _style()
    fig, ax = plt.subplots(figsize=(8.5, 6))
    risk = -sw["cvar95"]          # express tail loss as a positive risk axis
    ret = sw["mean_roe"]
    # restrict to the sane-leverage region; ROE explodes as equity vanishes.
    e0 = sw["e0"]
    stable = e0 > max(0.25 * np.nanmax(e0), 1e-9)
    sc = ax.scatter(risk[stable], ret[stable], c=sw.values[stable], cmap="viridis",
                    s=55, zorder=3)
    ax.plot(risk[stable], ret[stable], color=C_NEUTRAL, lw=0.8, alpha=0.5, zorder=2)
    for xr, yr, v in zip(risk[stable], ret[stable], sw.values[stable]):
        ax.annotate(f"{v:.3g}", (xr, yr), fontsize=6.5, xytext=(4, 3),
                    textcoords="offset points")
    # mark the best risk-adjusted (max ROE per unit tail risk) in the stable set
    rac = np.where(stable, ret / np.maximum(risk, 1e-9), -np.inf)
    best = int(np.argmax(rac))
    ax.plot([0, risk[best]], [0, ret[best]], color=C_PROFIT, lw=1.2, ls="--", alpha=0.8)
    ax.scatter([risk[best]], [ret[best]], s=140, facecolor="none",
               edgecolor=C_PROFIT, lw=2, zorder=4,
               label=f"best return/risk @ {sw.param}={sw.values[best]:.3g}")
    ax.axhline(0, color=C_NEUTRAL, lw=1, ls=":")
    ax.set_xlim(left=0)
    ax.xaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel("tail risk  |CVaR95|")
    ax.set_ylabel("mean ROE")
    ax.legend(fontsize=8, loc="upper left")
    cb = fig.colorbar(sc, ax=ax); cb.set_label(sw.param)
    ax.set_title(title or f"Risk–return frontier as {sw.param} varies (sane-leverage region)",
                 fontsize=11)
    fig.tight_layout()
    return fig


# --------------------------------------------------------------------------- #
#  7. Monte-Carlo convergence
# --------------------------------------------------------------------------- #
def plot_convergence(res: Result, title: str = ""):
    _style()
    roe = res.roe[np.isfinite(res.roe)]
    n = roe.size
    running = np.cumsum(roe) / np.arange(1, n + 1)
    running_var = np.cumsum(roe ** 2) / np.arange(1, n + 1) - running ** 2
    stderr = np.sqrt(np.maximum(running_var, 0) / np.arange(1, n + 1))
    idx = np.unique(np.linspace(100, n - 1, 2000).astype(int))

    fig, ax = plt.subplots(figsize=(9, 5))
    ax.plot(idx, running[idx], color=C_ACCENT, lw=1.5, label="running mean ROE")
    ax.fill_between(idx, running[idx] - 1.96 * stderr[idx],
                    running[idx] + 1.96 * stderr[idx],
                    color=C_ACCENT, alpha=0.2, label="95% CI")
    ax.axhline(running[-1], color=C_PROFIT, lw=1, ls="--",
               label=f"final {running[-1]*100:.3f}%")
    ax.set_xscale("log")
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel("number of scenarios")
    ax.set_ylabel("mean ROE")
    ax.legend(fontsize=8)
    ax.set_title(title or "Monte-Carlo convergence of mean ROE", fontsize=11)
    fig.tight_layout()
    return fig


# --------------------------------------------------------------------------- #
#  Optimisation figures  (depend on leverage_sim.optimize)
# --------------------------------------------------------------------------- #
def plot_conditional_optimum(records, fix: str = "ltv", objective: str = "risk_adjusted",
                             title: str = "", ruin_cap: float = 0.01):
    """The headline answer: for each value of `fix` (e.g. LTV / debt level), the
    optimal tower depth N and the advance rate that achieves it."""
    from . import optimize as O
    _style()
    kw = {"ruin_cap": ruin_cap} if objective == "roe_capped" else {}
    co = O.conditional_optimum(records, fix, objective, **kw)
    xs = np.array(list(co.keys()))
    Ns = np.array([co[v].decisions["n_rungs"] for v in xs])
    adv = np.array([co[v].decisions["advance_rate"] for v in xs])
    score_roe = np.array([co[v].summary.mean_roe for v in xs])

    fig, ax = plt.subplots(figsize=(9.5, 5.4))
    ax.step(xs, Ns, where="mid", color=C_ACCENT, lw=2.4, marker="o", ms=6,
            label="ideal N (tower depth)")
    for x, n, a in zip(xs, Ns, adv):
        ax.annotate(f"α={a:.2f}", (x, n), fontsize=7, xytext=(0, 9),
                    textcoords="offset points", ha="center", color=C_NEUTRAL)
    ax.set_xlabel(f"{fix}  (debt level)" if fix == "ltv" else fix)
    ax.set_ylabel("ideal number of rungs N", color=C_ACCENT)
    ax.tick_params(axis="y", labelcolor=C_ACCENT)
    ax.set_ylim(0, Ns.max() + 1.5)

    ax2 = ax.twinx(); ax2.grid(False)
    ax2.plot(xs, score_roe, color=C_PROFIT, lw=1.6, ls="--", marker="s", ms=4,
             label="achieved mean ROE")
    ax2.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax2.set_ylabel("achieved mean ROE", color=C_PROFIT)
    ax2.tick_params(axis="y", labelcolor=C_PROFIT)

    h1, l1 = ax.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax.legend(h1 + h2, l1 + l2, loc="upper right", fontsize=8)
    ax.set_title(title or f"Optimal tower depth vs {fix}  ({O.OBJECTIVE_LABELS[objective]})",
                 fontsize=11)
    fig.tight_layout()
    return fig


def plot_optimum_heatmap(records, x: str = "ltv", y: str = "n_rungs",
                         objective: str = "risk_adjusted", title: str = "",
                         ruin_cap: float = 0.01):
    """Best achievable objective on each (x, y) cell, maximised over all other
    decision variables; the global optimum is starred."""
    from . import optimize as O
    _style()
    kw = {"ruin_cap": ruin_cap} if objective == "roe_capped" else {}
    xv, yv, grid = O.cell_optimum(records, x, y, objective, **kw)
    disp = grid * 100 if objective in ("roe_capped",) else grid
    fig, ax = plt.subplots(figsize=(9, 6))
    cmap = plt.cm.viridis.copy(); cmap.set_bad("#dddddd")
    im = ax.imshow(disp, origin="lower", aspect="auto", cmap=cmap)
    ax.set_xticks(range(len(xv))); ax.set_xticklabels([f"{v:.3g}" for v in xv],
                                                      rotation=45, ha="right", fontsize=7)
    ax.set_yticks(range(len(yv))); ax.set_yticklabels([f"{v:.3g}" for v in yv], fontsize=7)
    ax.set_xlabel(x); ax.set_ylabel(y)
    # star the global optimum
    if np.isfinite(grid).any():
        iy, ix = np.unravel_index(np.nanargmax(grid), grid.shape)
        ax.scatter([ix], [iy], marker="*", s=420, color="#ffd400",
                   edgecolor="black", lw=0.8, zorder=5)
        b = O.best(records, objective, **kw)
        d = b.decisions
        ax.set_title((title or f"{O.OBJECTIVE_LABELS[objective]}") +
                     f"\n★ best: N={d['n_rungs']}, ltv={d['ltv']:.2f}, α={d['advance_rate']:.2f}, "
                     f"spread={d['spread_base']*100:.1f}%, {d['cure_policy']}", fontsize=10)
    unit = " (%)" if objective == "roe_capped" else ""
    cb = fig.colorbar(im, ax=ax, extend="min")
    cb.set_label(f"best {objective}{unit}  [grey = infeasible]")
    fig.tight_layout()
    return fig


def plot_advance_risk_transfer(base: TowerParams, alphas=None, n_sims=150_000,
                               title: str = ""):
    """Two faces of the advance rate. Left: it transfers absolute risk to the
    issuer (our loss-given-default and expected loss per invoice both fall, and
    skin-in-the-game lowers the default rate). Right: but advancing less also
    thins our equity, so ROE rises *and* ruin-on-equity rises — it is also a
    leverage lever, not a free risk cut."""
    _style()
    alphas = np.array(alphas if alphas is not None else np.linspace(1.0, 0.55, 19))
    roe, ruin, e0 = [], [], []
    lgd, exp_loss, pdef_eff, issuer = [], [], [], []      # per-invoice absolutes
    for a in alphas:
        p = base.copy(advance_rate=float(a), n_sims=n_sims)
        s = summarize(simulate(p))
        roe.append(s.mean_roe); ruin.append(s.prob_ruin); e0.append(s.e0)
        tw = build_tower(p)
        our_loss = np.maximum(0.0, tw.advance - p.recovery_rate * tw.face)  # LGD per rung
        lgd.append(float(our_loss.mean()))
        exp_loss.append(float((tw.pdef * our_loss).mean()))
        pdef_eff.append(float(tw.pdef.mean()))
        issuer.append(float(((1 - a) * tw.price).mean()))     # holdback the issuer risks
    roe, ruin, e0, lgd, exp_loss, pdef_eff, issuer = map(
        np.array, (roe, ruin, e0, lgd, exp_loss, pdef_eff, issuer))
    stable = e0 > 0.25 * np.nanmax(np.abs(e0))

    fig, (axl, axr) = plt.subplots(1, 2, figsize=(13.5, 5.4))

    # --- left: absolute risk transfer (deterministic, always well-defined) ---
    axl.plot(alphas, lgd, color=C_LOSS, lw=2, marker="o", ms=3,
             label="our loss-given-default / invoice")
    axl.plot(alphas, issuer, color=C_PROFIT, lw=1.8, ls="--", marker="s", ms=3,
             label="issuer's holdback at risk / invoice")
    axl.invert_xaxis()
    axl.set_xlabel("advance rate α  (advance less →)")
    axl.set_ylabel("currency per invoice (face=100)")
    axl.set_title("absolute risk transferred to the issuer")
    axr0 = axl.twinx(); axr0.grid(False)
    axr0.plot(alphas, pdef_eff, color="#ef8a62", lw=1.6, ls="-.", marker="v", ms=3,
              label="effective default rate (skin in the game)")
    axr0.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axr0.set_ylabel("effective default rate", color="#b35806")
    axr0.tick_params(axis="y", labelcolor="#b35806"); axr0.set_ylim(bottom=0)
    h1, l1 = axl.get_legend_handles_labels(); h2, l2 = axr0.get_legend_handles_labels()
    axl.legend(h1 + h2, l1 + l2, fontsize=8, loc="upper left")

    # --- right: portfolio effect on equity (the leverage caveat) ---
    axr.plot(alphas, roe, color=C_ACCENT, lw=2, marker="o", ms=3, label="mean ROE")
    axr.axhline(0, color=C_NEUTRAL, lw=1, ls=":")
    axr.invert_xaxis()
    axr.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axr.set_xlabel("advance rate α  (advance less →)")
    axr.set_ylabel("mean ROE", color=C_ACCENT); axr.tick_params(axis="y", labelcolor=C_ACCENT)
    if stable.any():
        rr = roe[stable]
        axr.set_ylim(min(0, rr.min()) - 0.02, rr.max() + 0.05)
    if (~stable).any():
        axr.axvspan(alphas[~stable].max(), alphas.min(), color=C_WARN, alpha=0.07)
        axr.text(alphas[~stable].max(), axr.get_ylim()[1], " self-funding\n (E0→0)",
                 color=C_WARN, fontsize=7.5, va="top", ha="right")
    axr2 = axr.twinx(); axr2.grid(False)
    axr2.plot(alphas, ruin, color=C_WARN, lw=2, marker="^", ms=3, label="P(ruin) on equity")
    axr2.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    axr2.set_ylabel("P(ruin)", color=C_WARN); axr2.tick_params(axis="y", labelcolor=C_WARN)
    axr2.set_ylim(bottom=0)
    h1, l1 = axr.get_legend_handles_labels(); h2, l2 = axr2.get_legend_handles_labels()
    axr.legend(h1 + h2, l1 + l2, fontsize=8, loc="upper left")
    axr.set_title("portfolio effect: thinner equity raises ROE *and* ruin")

    fig.suptitle(title or "Advance rate: risk transfer (absolute) vs leverage (on equity)",
                 fontsize=12)
    fig.tight_layout(rect=(0, 0, 1, 0.95))
    return fig


def plot_pareto(records, objectives=("roe_capped", "risk_adjusted", "profit"),
                title: str = "", ruin_cap: float = 0.01):
    """All feasible configs in (tail risk, return) space, with the Pareto front
    and each objective's optimum marked."""
    from . import optimize as O
    _style()
    feas = [r for r in records if r.feasible and np.isfinite(r.summary.mean_roe)
            and r.summary.cvar95 < 0]
    risk = np.array([-r.summary.cvar95 for r in feas])
    ret = np.array([r.summary.mean_roe for r in feas])
    lev = np.array([r.summary.leverage_multiple for r in feas])

    fig, ax = plt.subplots(figsize=(9.5, 6.2))
    sc = ax.scatter(risk, ret, c=lev, cmap="viridis", s=14, alpha=0.5, zorder=2)
    cb = fig.colorbar(sc, ax=ax); cb.set_label("leverage multiple")

    front = O.pareto_front(records)
    fr = np.array([-r.summary.cvar95 for r in front])
    fre = np.array([r.summary.mean_roe for r in front])
    ax.plot(fr, fre, color=C_LOSS, lw=2, marker="o", ms=4, zorder=4,
            label="Pareto frontier")

    markers = {"roe_capped": ("P", "#000000"), "risk_adjusted": ("*", "#ffd400"),
               "profit": ("D", "#2166ac")}
    for obj in objectives:
        kw = {"ruin_cap": ruin_cap} if obj == "roe_capped" else {}
        b = O.best(records, obj, **kw)
        if b is None:
            continue
        m, c = markers[obj]
        ax.scatter([-b.summary.cvar95], [b.summary.mean_roe], marker=m, s=240,
                   color=c, edgecolor="black", lw=0.8, zorder=6,
                   label=f"{obj}: N={b.decisions['n_rungs']},ltv={b.decisions['ltv']:.2f},"
                         f"α={b.decisions['advance_rate']:.2f}")
    ax.axhline(0, color=C_NEUTRAL, lw=1, ls=":")
    ax.set_xlim(left=0)
    ax.xaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.yaxis.set_major_formatter(PercentFormatter(xmax=1.0))
    ax.set_xlabel("tail risk  |CVaR95|"); ax.set_ylabel("mean ROE")
    ax.legend(fontsize=7.5, loc="lower right")
    ax.set_title(title or "Decision-space Pareto frontier (feasible configs only)",
                 fontsize=11)
    fig.tight_layout()
    return fig
