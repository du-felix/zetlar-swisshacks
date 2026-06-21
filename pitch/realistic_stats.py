#!/usr/bin/env python3
"""Research-calibrated 'realistic' scenario — emit the exact deck numbers."""
import sys
sys.path.insert(0, "/Users/felixdu/Documents/dev/swisshacks/simulation")
import numpy as np
from leverage_sim import scenarios, simulate, summarize

base = scenarios.PRESETS["base"]
# research-calibrated: insured recovery, pricing-power spread (net of dilution),
# low buyer default + dilution buffer, HONEST single-corridor correlation, cheap senior, small holdback
real = base.copy(recovery_rate=0.75, spread_base=0.05, default_prob=0.006,
                 correlation=0.12, interest_rate=0.013, advance_rate=0.97)

def at(p, ltv, sims=300_000):
    s = summarize(simulate(p.copy(ltv=ltv, n_sims=sims)))
    return dict(roe=s.mean_roe, med=s.median_roe, cvar=s.cvar95, var=s.var95,
                ruin=s.prob_ruin, lev=s.leverage_multiple, e0=s.e0)
ann = lambda r: ((1 + r) ** 4 - 1) * 100   # naive 4-cycle compound (upper bound)

print("REALISTIC: recovery 75% | spread 5%/cyc | default 0.6% | correlation 0.12 | funding 1.3% | advance 97%")
print(f"{'ltv':>5}{'lev':>7}{'ROE/cyc':>9}{'median':>8}{'CVaR95':>9}{'ruin':>8}")
for ltv in np.arange(0.70, 1.06, 0.025):
    d = at(real, ltv, 150_000)
    flag = "  <-- cliff (ruin>0.5%)" if d["ruin"] > 0.005 else ""
    print(f"{ltv:5.2f}{d['lev']:6.1f}x{d['roe']*100:8.2f}%{d['med']*100:7.2f}%{d['cvar']*100:8.1f}%{d['ruin']*100:7.2f}%{flag}")

def find(target_lev=None, ruin_cap=None, lev_cap=8.0):
    best = None
    for ltv in np.arange(0.65, 1.08, 0.01):
        d = at(real, ltv, 120_000)
        if target_lev is not None:
            if best is None or abs(d["lev"] - target_lev) < abs(best[1]["lev"] - target_lev):
                best = (ltv, d)
        elif d["ruin"] <= ruin_cap and d["lev"] <= lev_cap and d["e0"] > 0:
            best = (ltv, d)
    return best

prL, pr = find(target_lev=3.0)
moL, mo = find(ruin_cap=0.005)
print(f"\nPRUDENT  (~3x): ltv {prL:.2f}  lev {pr['lev']:.1f}x  ROE {pr['roe']*100:.1f}%/cyc  median {pr['med']*100:.1f}%  CVaR {pr['cvar']*100:.1f}%  ruin {pr['ruin']*100:.2f}%")
print(f"MODERATE (disc): ltv {moL:.2f}  lev {mo['lev']:.1f}x  ROE {mo['roe']*100:.1f}%/cyc  median {mo['med']*100:.1f}%  CVaR {mo['cvar']*100:.1f}%  ruin {mo['ruin']*100:.2f}%")
print(f"  annualized x4 (compounded, upper bound): prudent mean {ann(pr['roe']):.0f}% ; moderate mean {ann(mo['roe']):.0f}%")
st = at(real.copy(correlation=0.20, recovery_rate=0.40), moL)
print(f"\nSTRESS @ moderate ltv {moL:.2f} (correlation 0.20, recovery 40%): meanROE {st['roe']*100:.1f}%  CVaR {st['cvar']*100:.1f}%  ruin {st['ruin']*100:.2f}%")
