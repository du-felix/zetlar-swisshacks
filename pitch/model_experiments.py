#!/usr/bin/env python3
"""Pin the knee + test improvement levers at a DISCIPLINED operating point (real model)."""
import sys
sys.path.insert(0, "/Users/felixdu/Documents/dev/swisshacks/simulation")
import numpy as np
from leverage_sim import scenarios, simulate, summarize, sweep_1d

base = scenarios.PRESETS["base"]

def op_ltv(p, lo=0.70, hi=1.25, n=56, sims=150_000, ruin_cap=0.005):
    """Largest leverage that still keeps P(ruin) <= cap — the disciplined knee."""
    sw = sweep_1d(p.copy(n_sims=sims), "ltv", np.linspace(lo, hi, n), n_sims=sims)
    ok = (sw["prob_ruin"] <= ruin_cap) & (sw["e0"] > 1e-6)
    i = int(np.where(ok)[0][-1]) if ok.any() else 0
    return float(sw.values[i])

def at(p, ltv, sims=300_000):
    s = summarize(simulate(p.copy(ltv=ltv, n_sims=sims)))
    return dict(roe=s.mean_roe, med=s.median_roe, cvar=s.cvar95, ruin=s.prob_ruin,
                lev=s.leverage_multiple, e0=s.e0)

ann = lambda r: ((1 + r) ** 4 - 1) * 100   # 4 quarterly cycles, compounded

print("="*74)
print("1) WHY THE KNEE IS ~1.03, NOT 1.0  —  equity E0 = 485 - 400*ltv thins as ltv rises")
print("="*74)
print(f"  {'ltv':>5} {'equity':>8} {'leverage':>9} {'meanROE':>8} {'CVaR95':>8} {'P(ruin)':>8}")
for ltv in (0.80, 0.90, 1.00, 1.03, 1.05, 1.10):
    d = at(base, ltv, 120_000)
    print(f"  {ltv:5.2f} {d['e0']:8.1f} {d['lev']:7.2f}x {d['roe']*100:7.2f}% {d['cvar']*100:7.1f}% {d['ruin']*100:7.2f}%")
sw = sweep_1d(base.copy(n_sims=200_000), "ltv", np.linspace(0.95, 1.10, 61), n_sims=200_000)
cross = sw.values[np.where(sw["prob_ruin"] > 0.005)[0][0]]
print(f"\n  Fine sweep (step 0.0025): ruin stays ~0.1% then crosses 0.5% at ltv = {cross:.4f}")
print("  -> NOT an error. You pay ~0.97*face but borrow against face, so equity survives")
print("     a little past ltv=1.0; the cliff is where a bad draw first exceeds equity.")

print("\n" + "="*74)
print("2) IMPROVEMENT LEVERS  —  one change from base, ALL at the SAME disciplined ltv=1.00 (~6x)")
print("="*74)
levers = {
    "BASE (as-is)":                       {},
    "recovery 20%->75%  (insure)":        {"recovery_rate": 0.75},
    "spread 2.2%->3.5%  (pricing power)": {"spread_base": 0.035},
    "default 1.0%->0.5%  (underwriting)": {"default_prob": 0.005},
    "funding 1.5%->1.0%  (cheap senior)": {"interest_rate": 0.010},
    "correlation .05->.02 (diversify)":   {"correlation": 0.02},
}
print(f"  {'lever':<36} {'lev':>6} {'ROE/cyc':>8} {'~ann':>7} {'CVaR95':>8} {'P(ruin)':>8}")
for name, chg in levers.items():
    d = at(base.copy(**chg), 1.00)
    print(f"  {name:<36} {d['lev']:5.1f}x {d['roe']*100:7.2f}% {ann(d['roe']):6.0f}% {d['cvar']*100:7.1f}% {d['ruin']*100:7.2f}%")

print("\n" + "="*74)
print("3) REALISTIC COMBINED  (insured + pricing power + small holdback) at disciplined ltv=1.00")
print("="*74)
real = base.copy(recovery_rate=0.75, spread_base=0.035, advance_rate=0.97,
                 correlation=0.06, interest_rate=0.013)
d = at(real, 1.00)
print(f"  leverage = {d['lev']:.1f}x   (disciplined, well below the cliff)")
print(f"  per-cycle:  mean {d['roe']*100:.2f}%   median {d['med']*100:.2f}%   CVaR95 {d['cvar']*100:.1f}%   P(ruin) {d['ruin']*100:.3f}%")
print(f"  ~annualized (x4): mean {ann(d['roe']):.0f}%   median {ann(d['med']):.0f}%")
print(f"  headroom: with these params the ruin-cliff moves out to ltv = {op_ltv(real):.2f} (more room, but we cap leverage by policy)")

print("\n" + "="*74)
print("4) HONEST STRESS  —  realistic config at ltv=1.00, but insurer disputes + buyers default together")
print("="*74)
st = at(real.copy(recovery_rate=0.30, correlation=0.30), 1.00)
print(f"  recovery->30%, correlation->0.30:  mean {st['roe']*100:.2f}%   CVaR95 {st['cvar']*100:.1f}%   P(ruin) {st['ruin']*100:.2f}%")
print("  -> the tail is insurer + concentration, not the average. That's what the covenant caps.")
