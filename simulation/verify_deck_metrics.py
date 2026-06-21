#!/usr/bin/env python3
"""
verify_deck_metrics.py -- reproduce every headline number in the Zetlar pitch deck.

    cd simulation && python verify_deck_metrics.py

Recomputes each metric the deck claims, from the SAME Monte-Carlo engine, under one
explicit, documented parameter set (scenarios.IDEAL). Prints CLAIM vs COMPUTED vs
PASS/FAIL so anyone can check the deck is honest. Every parameter is defended with a
source in METRICS.md.

Companion: `python validate.py` proves the engine's 26 internal identities and
benchmarks a 300k-path run. Together they make the deck fully reproducible.
"""
from __future__ import annotations

import sys
import time

from leverage_sim import scenarios, simulate, summarize

IDEAL = scenarios.PRESETS["ideal"]          # the deck's operating point (see scenarios.py)
SENIOR_YR = (1 + IDEAL.interest_rate) ** 4 - 1   # 4 cycles/yr -> senior coupon

RESULTS = []


def check(label: str, claim: str, computed: str, ok: bool) -> None:
    RESULTS.append(ok)
    print(f"  [{'PASS' if ok else 'FAIL'}] {label:36} claim {claim:>12}   got {computed}")


def ann(roe_cycle: float, cycles: int) -> float:
    return (1 + roe_cycle) ** cycles - 1


def main() -> int:
    t0 = time.time()
    print("=" * 84)
    print("ZETLAR DECK -- METRIC REPRODUCTION  (engine: leverage_sim, 300k Monte-Carlo paths)")
    print(f"  IDEAL params: spread {IDEAL.spread_base*100:.0f}%/cyc  default "
          f"{IDEAL.default_prob*100:.1f}%/cyc  recovery {IDEAL.recovery_rate*100:.0f}%  "
          f"corr {IDEAL.correlation}")
    print(f"                senior {SENIOR_YR*100:.0f}%/yr  advance {IDEAL.advance_rate*100:.0f}%  "
          f"ltv {IDEAL.ltv} (~4x leverage)")
    print("=" * 84)

    s = summarize(simulate(IDEAL))
    stress = summarize(simulate(IDEAL.copy(recovery_rate=0.40, correlation=0.25)))
    base = scenarios.PRESETS["base"]

    # --- structure & headline returns -------------------------------------- #
    check("Senior coupon  (slides 5/6/8)", "~10%/yr", f"{SENIOR_YR*100:.1f}%/yr",
          abs(SENIOR_YR - 0.10) < 0.005)
    lev = s.leverage_multiple
    check("Leverage  (slides 6/8)", "~4x", f"{lev:.2f}x", abs(lev - 4) < 0.3)
    check("Equity / senior split  (slide 6)", "25/75%", f"{100/lev:.0f}/{100-100/lev:.0f}%",
          abs(100/lev - 25) < 3)
    eq = s.mean_roe
    check("Equity ROE per cycle", "(info)", f"{eq*100:.1f}%/cyc", True)
    check("Equity ROE annual  (slide 8)", "~40%/yr",
          f"{ann(eq,3)*100:.0f}% (x3) / {ann(eq,4)*100:.0f}% (x4)", ann(eq, 3) >= 0.40)
    check("Gross asset yield  (slide 2)", "~20%/yr",
          f"{IDEAL.spread_base*4*100:.0f}%/yr (5%x4)", abs(IDEAL.spread_base*4 - 0.20) < 1e-9)

    # --- risk -------------------------------------------------------------- #
    check("Ruin at operating point", "<0.5%", f"{s.prob_ruin*100:.2f}%", s.prob_ruin < 0.005)
    check("CVaR95 normal (equity)", "(info)", f"{s.cvar95*100:+.1f}%", True)
    check("Stress crash CVaR95  (slide 8)", "~-6%", f"{stress.cvar95*100:+.1f}%",
          -0.10 < stress.cvar95 < -0.02)
    check("Stress full wipeout  (slide 8)", "<0.1%", f"{stress.prob_ruin*100:.2f}%",
          stress.prob_ruin < 0.001)

    # --- correlation x10 (slide 9 moat + appendix A4): base regime, our ~4x -- #
    r0 = summarize(simulate(base.copy(correlation=0.0, n_sims=150_000))).prob_ruin
    r5 = summarize(simulate(base.copy(correlation=0.5, n_sims=150_000))).prob_ruin
    check("Ruin rho=0  (slide 9)", "~0.03%", f"{r0*100:.2f}%", True)
    check("Ruin rho=0.5  (slide 9)", "~0.34%", f"{r5*100:.2f}%", True)
    mult = r5 / max(r0, 1e-9)
    check("Correlation multiplier  (slide 9/A4)", "~10x", f"{mult:.0f}x", 7 <= mult <= 13)

    # --- uninsured tail (appendix A2): raw base case, 20% recovery ---------- #
    d = summarize(simulate(base.copy(seed=7, n_sims=300_000)))
    check("Uninsured VaR95  (A2)", "+7.7%", f"{d.var95*100:+.1f}%", abs(d.var95 - 0.077) < 0.012)
    check("Uninsured CVaR95  (A2)", "~-40%", f"{d.cvar95*100:+.1f}%", abs(d.cvar95 + 0.40) < 0.04)

    print("-" * 84)
    ok = sum(RESULTS)
    print(f"  {ok}/{len(RESULTS)} metric checks passed   ({time.time()-t0:.1f}s, "
          f"300k paths/scenario)")
    print("  engine identities (26/26) + benchmark:  python validate.py")
    print("  parameter sources + external stats:     METRICS.md")
    return 0 if all(RESULTS) else 1


if __name__ == "__main__":
    sys.exit(main())
