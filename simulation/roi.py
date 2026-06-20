#!/usr/bin/env python3
"""
Reproduce the ROI figures quoted in conversation — fully auditable.

    python roi.py                      # $100k of equity
    python roi.py --capital 500_000_000   # $500M
    python roi.py --capital 500e6 --at-scale   # add the capacity-realistic config

Everything here is the SAME engine validated by `validate.py` (26 invariant
checks). The only thing this script adds is (a) mapping ROE -> dollars on a given
equity base and (b) compounding `cycles` independent quarterly ROE draws into an
annual distribution, clipped at -100% (you cannot lose more than you commit).

Key fact this script also PROVES: the model is scale-invariant — the percentage
ROI on $100k and on $500M is identical to Monte-Carlo error (see the assertion at
the bottom). Absolute dollars scale linearly; percentages do not move. What makes
$500M different in reality (capacity, spread compression, correlation) is NOT in
the model and must be applied by hand — see the `AT_SCALE` config.
"""

from __future__ import annotations

import argparse
import numpy as np

from leverage_sim import TowerParams, simulate, summarize

# --------------------------------------------------------------------------- #
#  Assumptions (edit these — every number downstream follows from them)
# --------------------------------------------------------------------------- #
# Realistic small/mid-scale market: 2% spread per ~3-month cycle, 1.5% funding
# cost per cycle, 1.5% buyer default, 25% recovery, light correlation, 85%
# advance with skin-in-the-game lowering defaults.
REAL = dict(
    face_base=100.0,
    spread_base=0.020, spread_slope=0.002,
    interest_rate=0.015,
    default_prob=0.015, recovery_rate=0.25,
    correlation=0.08,
    advance_rate=0.85, skin_elasticity=0.30,
    cure_policy="oracle",
)
# A correlated downturn (2008/COVID-style) used for the stress column.
STRESS = dict(default_prob=0.030, default_prob_slope=0.005,
              recovery_rate=0.15, correlation=0.35)

# Leverage ladder: (label, n_rungs, ltv).
LADDER = [
    ("SAFE",     3, 0.70),
    ("MODERATE", 5, 0.85),
    ("PUNCHY",   6, 0.93),
]

# Capacity-realistic config for a very large book: spread compressed to ~1.3%,
# correlation up (single-corridor concentration), prudent leverage.
AT_SCALE = dict(REAL, spread_base=0.013, spread_slope=0.001, correlation=0.15)
AT_SCALE_LADDER = [("AT-SCALE (≈3x, compressed)", 4, 0.78)]

CYCLES_PER_YEAR = 4
N_SIMS = 150_000


def annual_roe(p: TowerParams, cycles: int = CYCLES_PER_YEAR, seed0: int = 500) -> np.ndarray:
    """Compound `cycles` independent quarterly ROE draws into an annual return."""
    draws = []
    for c in range(cycles):
        r = simulate(p.copy(n_sims=N_SIMS, seed=seed0 + c)).roe
        draws.append(np.clip(r, -1.0, None))      # cannot lose > committed equity
    R = np.vstack(draws)
    R = R[:, np.all(np.isfinite(R), axis=0)]       # drop self-funding (NaN) paths
    return np.prod(1.0 + R, axis=0) - 1.0


def usd(x: float) -> str:
    a = abs(x)
    s = "-" if x < 0 else " "
    if a >= 1e9:
        return f"{s}${a/1e9:6.2f}B"
    if a >= 1e6:
        return f"{s}${a/1e6:6.2f}M"
    return f"{s}${a:>10,.0f}"


def report_row(label: str, n: int, ltv: float, cap: float,
               market: dict, stress: dict) -> None:
    p = TowerParams(n_rungs=n, ltv=ltv, **market)
    s = summarize(simulate(p.copy(n_sims=N_SIMS)))
    a = annual_roe(p)
    ast = annual_roe(p.copy(**stress))
    qa, qst = (lambda q: np.quantile(a, q)), (lambda q: np.quantile(ast, q))

    print(f"{label:30}  leverage x{s.leverage_multiple:4.1f}   "
          f"controls {usd(s.leverage_multiple*cap)} of invoices")
    print(f"   per cycle (quarter): mean ROE {s.mean_roe*100:6.2f}%   "
          f"P(loss) {s.prob_loss*100:4.1f}%   P(ruin) {s.prob_ruin*100:4.2f}%   "
          f"bad-cycle CVaR95 {s.cvar95*100:6.1f}%")
    print(f"   NORMAL year:  median {np.median(a)*100:6.1f}% = {usd(np.median(a)*cap)}   "
          f"mean {a.mean()*100:6.1f}% = {usd(a.mean()*cap)}   "
          f"5th-pct {qa(0.05)*100:6.1f}% = {usd(qa(0.05)*cap)}   P(down yr) {(a<0).mean()*100:4.1f}%")
    print(f"   STRESS year:  median {np.median(ast)*100:6.1f}% = {usd(np.median(ast)*cap)}   "
          f"mean {ast.mean()*100:6.1f}% = {usd(ast.mean()*cap)}   "
          f"worst 1% {qst(0.01)*100:6.1f}% = {usd(qst(0.01)*cap)}")
    print()


def scale_invariance_check() -> None:
    """Prove ROE is identical regardless of the absolute money unit."""
    base = TowerParams(n_rungs=5, ltv=0.85, **REAL)
    small = summarize(simulate(base.copy(face_base=100.0, n_sims=N_SIMS)))
    large = summarize(simulate(base.copy(face_base=5_000_000.0, n_sims=N_SIMS)))
    diff = abs(small.mean_roe - large.mean_roe)
    print("scale-invariance check (same config, face unit 100 vs 5,000,000):")
    print(f"   mean ROE  small-unit {small.mean_roe*100:.4f}%   "
          f"large-unit {large.mean_roe*100:.4f}%   |Δ| {diff*100:.2e}%")
    assert diff < 1e-9, "ROE must be scale-invariant"
    print("   ✓ percentages are identical — only absolute dollars scale.\n")


def main() -> None:
    ap = argparse.ArgumentParser(description="Auditable ROI on the leverage vehicle")
    ap.add_argument("--capital", type=float, default=100_000.0,
                    help="investor equity in dollars (e.g. 500e6)")
    ap.add_argument("--cycles", type=int, default=CYCLES_PER_YEAR)
    ap.add_argument("--at-scale", action="store_true",
                    help="also show the capacity-realistic large-book config")
    args = ap.parse_args()

    cap = args.capital
    print(f"\n=== ROI on {usd(cap)} of equity  |  {args.cycles} cycles/yr  |  "
          f"{N_SIMS:,} sims/cycle ===\n")
    scale_invariance_check()
    for label, n, ltv in LADDER:
        report_row(label, n, ltv, cap, REAL, STRESS)
    if args.at_scale:
        print("--- capacity-realistic config for a very large book "
              "(spread compressed to 1.3%, correlation 0.15) ---\n")
        for label, n, ltv in AT_SCALE_LADDER:
            report_row(label, n, ltv, cap, AT_SCALE, STRESS)
    print("Reproduce the underlying engine checks with:  python validate.py")


if __name__ == "__main__":
    main()
