#!/usr/bin/env python3
"""
Command-line interface for the leveraged-tower Monte-Carlo model.

Examples
--------
    # full text report for a named scenario
    python run.py report --scenario base --sims 300000

    # generate every figure for a scenario into ./figures
    python run.py figures --scenario base --sims 300000

    # one-off sweep over LTV
    python run.py sweep --scenario base --param ltv --lo 0.6 --hi 1.3 --steps 36

    # 2-D heatmap of mean ROE over (ltv, correlation)
    python run.py heatmap --scenario base --x ltv 0.6 1.3 28 --y correlation 0 0.4 21

    # compare cure policies
    python run.py policies --scenario base --sims 300000

    # override any TowerParams field inline, e.g. --set n_rungs=8 ltv=1.1
    python run.py report --scenario base --set n_rungs=8 ltv=1.05 recovery_rate=0.15
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np

from leverage_sim import (
    TowerParams,
    simulate,
    summarize,
    format_summary,
    sweep_1d,
    sweep_2d,
    compare_policies,
    scenarios,
)
from leverage_sim import plots
from leverage_sim import optimize as optimize_mod

FIG_DIR = Path(__file__).parent / "figures"


def _bar(done: int, total: int) -> None:
    w = 28
    filled = int(w * done / total)
    sys.stdout.write(f"\r  [{'#' * filled}{'.' * (w - filled)}] {done}/{total}")
    sys.stdout.flush()
    if done == total:
        sys.stdout.write("\n")


def _coerce(v: str):
    for cast in (int, float):
        try:
            return cast(v)
        except ValueError:
            continue
    if v.lower() in ("true", "false"):
        return v.lower() == "true"
    return v


def _build_params(args) -> TowerParams:
    p = scenarios.PRESETS[args.scenario]
    changes = {}
    if getattr(args, "sims", None):
        changes["n_sims"] = args.sims
    if getattr(args, "seed", None) is not None:
        changes["seed"] = args.seed
    for kv in getattr(args, "set", None) or []:
        key, _, val = kv.partition("=")
        changes[key.strip()] = _coerce(val.strip())
    return p.copy(**changes) if changes else p


def _save(fig, name: str) -> None:
    FIG_DIR.mkdir(exist_ok=True)
    path = FIG_DIR / name
    fig.savefig(path, bbox_inches="tight")
    print(f"  saved {path}")


# --------------------------------------------------------------------------- #
def cmd_report(args) -> None:
    p = _build_params(args)
    t0 = time.time()
    res = simulate(p)
    s = summarize(res, ruin_frac=args.ruin_frac)
    print(format_summary(s, title=f"scenario: {args.scenario}  (policy={p.cure_policy})"))
    print(f"\n  [{p.n_sims:,} sims in {time.time() - t0:.2f}s]")


def cmd_figures(args) -> None:
    p = _build_params(args)
    print(f"scenario '{args.scenario}': simulating {p.n_sims:,} paths ...")
    res = simulate(p)
    print(format_summary(summarize(res, ruin_frac=args.ruin_frac),
                         title=f"scenario: {args.scenario}"))
    print("\nrendering figures ...")
    _save(plots.plot_distribution(res, title=f"{args.scenario}: ROE distribution"),
          f"{args.scenario}_distribution.png")
    _save(plots.plot_convergence(res, title=f"{args.scenario}: MC convergence"),
          f"{args.scenario}_convergence.png")

    print("  policy comparison ...")
    pol = compare_policies(p, n_sims=p.n_sims, ruin_frac=args.ruin_frac)
    _save(plots.plot_policy_comparison(pol, title=f"{args.scenario}: cure policies"),
          f"{args.scenario}_policies.png")

    print("  LTV sweep ...")
    sw = sweep_1d(p, "ltv", np.linspace(0.6, 1.3, 30), n_sims=args.sweep_sims,
                  ruin_frac=args.ruin_frac, progress=_bar)
    _save(plots.plot_sweep_1d(sw, title=f"{args.scenario}: leverage sweep"),
          f"{args.scenario}_ltv_sweep.png")
    _save(plots.plot_frontier(sw, title=f"{args.scenario}: risk–return vs LTV"),
          f"{args.scenario}_frontier.png")

    print("  correlation effect ...")
    _save(plots.plot_correlation_effect(p, [0.0, 0.05, 0.15, 0.3, 0.5],
                                        n_sims=args.sweep_sims,
                                        title=f"{args.scenario}: correlation"),
          f"{args.scenario}_correlation.png")

    print("  2-D heatmap (ltv × correlation) ...")
    sw2 = sweep_2d(p, "ltv", np.linspace(0.6, 1.3, 22),
                   "correlation", np.linspace(0.0, 0.4, 17),
                   n_sims=args.sweep_sims, ruin_frac=args.ruin_frac, progress=_bar)
    _save(plots.plot_heatmap(sw2, "mean_roe",
                             title=f"{args.scenario}: mean ROE (ltv × ρ)"),
          f"{args.scenario}_heatmap_roe.png")
    _save(plots.plot_heatmap(sw2, "prob_ruin", as_percent=True,
                             title=f"{args.scenario}: P(ruin) (ltv × ρ)"),
          f"{args.scenario}_heatmap_ruin.png")
    print("done.")


def cmd_sweep(args) -> None:
    p = _build_params(args)
    vals = np.linspace(args.lo, args.hi, args.steps)
    sw = sweep_1d(p, args.param, vals, n_sims=args.sweep_sims,
                  ruin_frac=args.ruin_frac, progress=_bar)
    _save(plots.plot_sweep_1d(sw, title=f"{args.scenario}: sweep over {args.param}"),
          f"{args.scenario}_{args.param}_sweep.png")
    _save(plots.plot_frontier(sw, title=f"{args.scenario}: frontier vs {args.param}"),
          f"{args.scenario}_{args.param}_frontier.png")


def cmd_heatmap(args) -> None:
    p = _build_params(args)
    px, xlo, xhi, xn = args.x
    py, ylo, yhi, yn = args.y
    sw = sweep_2d(p, px, np.linspace(float(xlo), float(xhi), int(xn)),
                  py, np.linspace(float(ylo), float(yhi), int(yn)),
                  n_sims=args.sweep_sims, ruin_frac=args.ruin_frac, progress=_bar)
    _save(plots.plot_heatmap(sw, args.field, title=f"{args.scenario}: {args.field}"),
          f"{args.scenario}_heatmap_{args.field}_{px}_{py}.png")


def cmd_policies(args) -> None:
    p = _build_params(args)
    pol = compare_policies(p, n_sims=p.n_sims, ruin_frac=args.ruin_frac)
    for name, pr in pol.items():
        print(format_summary(pr.summary, title=f"policy: {name}"))
        print()
    _save(plots.plot_policy_comparison(pol, title=f"{args.scenario}: cure policies"),
          f"{args.scenario}_policies.png")


def cmd_optimize(args) -> None:
    p = _build_params(args)
    axes = optimize_mod.QUICK_AXES if args.quick else optimize_mod.DECISION_AXES_DEFAULT
    n_combos = 1
    for v in axes.values():
        n_combos *= len(v)
    print(f"scenario '{args.scenario}': searching {n_combos:,} geometries × "
          f"{len(optimize_mod.CURE_POLICIES)} cure policies "
          f"@ {args.grid_sims:,} sims/cell ...")
    recs = optimize_mod.evaluate_grid(p, axes=axes, n_sims=args.grid_sims,
                                      ruin_frac=args.ruin_frac, progress=_bar)
    print(f"\n{len(recs):,} configurations evaluated.\n")
    print("BEST COMBINATION under each objective")
    print("=" * 78)
    print(optimize_mod.report_optima(recs, ruin_cap=args.ruin_cap))
    print("\nTop 5 risk-adjusted configurations:")
    for r in optimize_mod.top_k(recs, "risk_adjusted", 5):
        print("   " + optimize_mod.format_record(r))

    print("\nrendering optimisation figures ...")
    obj = args.objective
    _save(plots.plot_conditional_optimum(recs, "ltv", obj, ruin_cap=args.ruin_cap,
              title=f"{args.scenario}: ideal N vs debt level"),
          f"{args.scenario}_opt_idealN_vs_ltv.png")
    _save(plots.plot_optimum_heatmap(recs, "ltv", "n_rungs", obj, ruin_cap=args.ruin_cap,
              title=f"{args.scenario}: best {obj} over (N × LTV)"),
          f"{args.scenario}_opt_heatmap.png")
    _save(plots.plot_advance_risk_transfer(p, n_sims=max(args.grid_sims, 100_000),
              title=f"{args.scenario}: advance rate as risk-transfer lever"),
          f"{args.scenario}_opt_advance.png")
    _save(plots.plot_pareto(recs, ruin_cap=args.ruin_cap,
              title=f"{args.scenario}: decision-space Pareto frontier"),
          f"{args.scenario}_opt_pareto.png")
    print("done.")


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description="Leveraged invoice-factoring tower simulator")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("--scenario", default="base", choices=list(scenarios.PRESETS))
        sp.add_argument("--sims", type=int, default=None, help="override n_sims")
        sp.add_argument("--sweep-sims", type=int, default=120_000,
                        help="n_sims per cell inside sweeps/heatmaps")
        sp.add_argument("--seed", type=int, default=None)
        sp.add_argument("--ruin-frac", type=float, default=1.0,
                        help="ruin = losing >= this fraction of committed equity")
        sp.add_argument("--set", nargs="*", metavar="key=value",
                        help="override any TowerParams field")

    r = sub.add_parser("report", help="text risk report"); common(r); r.set_defaults(func=cmd_report)
    f = sub.add_parser("figures", help="render the full figure set"); common(f); f.set_defaults(func=cmd_figures)
    pol = sub.add_parser("policies", help="compare cure policies"); common(pol); pol.set_defaults(func=cmd_policies)

    s = sub.add_parser("sweep", help="1-D parameter sweep"); common(s)
    s.add_argument("--param", required=True)
    s.add_argument("--lo", type=float, required=True)
    s.add_argument("--hi", type=float, required=True)
    s.add_argument("--steps", type=int, default=30)
    s.set_defaults(func=cmd_sweep)

    h = sub.add_parser("heatmap", help="2-D parameter heatmap"); common(h)
    h.add_argument("--x", nargs=4, metavar=("param", "lo", "hi", "n"), required=True)
    h.add_argument("--y", nargs=4, metavar=("param", "lo", "hi", "n"), required=True)
    h.add_argument("--field", default="mean_roe")
    h.set_defaults(func=cmd_heatmap)

    o = sub.add_parser("optimize", help="search decision space for best combinations")
    common(o)
    o.add_argument("--grid-sims", type=int, default=40_000,
                   help="n_sims per configuration in the grid search")
    o.add_argument("--quick", action="store_true", help="coarser, faster grid")
    o.add_argument("--ruin-cap", type=float, default=0.01,
                   help="P(ruin) ceiling for the roe_capped objective")
    o.add_argument("--objective", default="risk_adjusted",
                   choices=list(optimize_mod.OBJECTIVES),
                   help="objective used for the figures")
    o.set_defaults(func=cmd_optimize)
    return ap


def main() -> None:
    args = build_parser().parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
