#!/usr/bin/env python3
"""
Self-validation: assert the engine obeys the identities it was designed around.
Run `python validate.py`. Every check prints PASS/FAIL; exit code is non-zero on
any failure. Also benchmarks a 300k-path run.
"""

from __future__ import annotations

import sys
import time

import numpy as np

from leverage_sim import TowerParams, simulate, build_tower, simulate_all_policies
from leverage_sim.model import _alive_contrib, simulate_defaults, break_index

FAILED = []


def check(name: str, ok: bool, detail: str = "") -> None:
    tag = "PASS" if ok else "FAIL"
    print(f"  [{tag}] {name}" + (f"  — {detail}" if detail else ""))
    if not ok:
        FAILED.append(name)


def approx(a, b, tol=1e-8) -> bool:
    return bool(np.all(np.abs(np.asarray(a) - np.asarray(b)) <= tol))


# --------------------------------------------------------------------------- #
print("1. Cash-flow identity: 'always cure' == localized closed form")
p = TowerParams(n_rungs=6, ltv=0.9, spread_slope=0.003, default_prob=0.03,
                correlation=0.1, cure_policy="always", n_sims=50_000, seed=1)
res = simulate(p)
tw = res.tower
rng = np.random.default_rng(p.seed)
D = simulate_defaults(tw, rng)
payoff = np.where(D, p.recovery_rate * tw.face, tw.face)
closed_form = (payoff - tw.price[None, :]).sum(axis=1) - p.interest_rate * tw.loan.sum()
check("profit == Σ(payoff-price) - r·Σloan (per scenario)",
      approx(res.profit, closed_form, 1e-6),
      f"max abs diff {np.max(np.abs(res.profit - closed_form)):.2e}")

# --------------------------------------------------------------------------- #
print("2. Policy dominance: oracle >= {always, never, depth, ev} per scenario")
base = TowerParams(n_rungs=6, ltv=0.92, default_prob=0.05, correlation=0.15,
                   recovery_rate=0.2, n_sims=80_000, seed=7)
tw = build_tower(base)
rng = np.random.default_rng(base.seed)
D = simulate_defaults(tw, rng)
a = _alive_contrib(tw, D)
prefix = np.concatenate([np.zeros((D.shape[0], 1)), np.cumsum(a, axis=1)], axis=1)
realised = {}
for pol in ("never", "always", "depth", "ev", "oracle"):
    b = break_index(build_tower(base.copy(cure_policy=pol)), D)
    realised[pol] = prefix[np.arange(D.shape[0]), b]
for pol in ("never", "always", "depth", "ev"):
    check(f"oracle >= {pol} (per scenario)",
          bool(np.all(realised["oracle"] >= realised[pol] - 1e-9)),
          f"min margin {np.min(realised['oracle'] - realised[pol]):.2e}")

# --------------------------------------------------------------------------- #
print("3. No-default scenarios: every policy gives the identical profit")
p = TowerParams(n_rungs=5, ltv=1.0, default_prob=0.0, correlation=0.0,
                n_sims=20_000, seed=3)
profits = {pol: simulate(p.copy(cure_policy=pol)).profit for pol in
           ("never", "always", "depth", "ev", "oracle")}
ref = profits["always"]
check("all policies equal when nobody defaults",
      all(approx(profits[pol], ref, 1e-9) for pol in profits),
      "spread captured minus interest, deterministic")
expected = (p.n_rungs * 0 + (build_tower(p).spread * build_tower(p).face).sum()
            - p.interest_rate * build_tower(p).loan.sum())
check("matches Σspread·F - r·Σloan", approx(ref[0], expected, 1e-6),
      f"{ref[0]:.4f} vs {expected:.4f}")

# --------------------------------------------------------------------------- #
print("4. Copula preserves marginal default probabilities")
p = TowerParams(n_rungs=8, default_prob=0.04, default_prob_slope=0.01,
                correlation=0.35, n_sims=400_000, seed=11)
tw = build_tower(p)
D = simulate_defaults(tw, np.random.default_rng(p.seed))
emp = D.mean(axis=0)
check("empirical default freq ≈ p_k (within MC error)",
      bool(np.all(np.abs(emp - tw.pdef) < 0.004)),
      f"max |emp-p| {np.max(np.abs(emp - tw.pdef)):.4f}")

# --------------------------------------------------------------------------- #
print("5. Correlation fattens the tail (same marginals)")
lo = simulate(p.copy(correlation=0.0, cure_policy="oracle"))
hi = simulate(p.copy(correlation=0.5, cure_policy="oracle"))
from leverage_sim.metrics import summarize
slo, shi = summarize(lo), summarize(hi)
check("CVaR95 more negative under high correlation",
      shi.cvar95 < slo.cvar95,
      f"ρ=0 CVaR95 {slo.cvar95:.4f}  vs  ρ=0.5 {shi.cvar95:.4f}")
check("std of ROE higher under high correlation",
      shi.std_roe > slo.std_roe, f"{slo.std_roe:.4f} -> {shi.std_roe:.4f}")

# --------------------------------------------------------------------------- #
print("6. Recovery edge cases (φ=1 default is a non-event under cure)")
# ltv low enough that repay < face, so curing a fully-recovered default is free.
p = TowerParams(n_rungs=4, ltv=0.8, default_prob=0.5, recovery_rate=1.0,
                correlation=0.0, n_sims=20_000, seed=5)
r_nodef = simulate(p.copy(default_prob=0.0, cure_policy="always")).profit
for pol in ("always", "oracle"):
    r_full = simulate(p.copy(cure_policy=pol)).profit
    check(f"φ=1 ⇒ profit == no-default profit under '{pol}'",
          approx(r_full, r_nodef, 1e-6),
          f"means {r_full.mean():.4f} vs {r_nodef.mean():.4f}")
# and 'never' must be strictly worse (it forfeits recoverable chains)
r_never = simulate(p.copy(cure_policy="never")).profit
check("'never' strictly worse than 'always' even at φ=1 (forfeits recovery)",
      r_never.mean() < r_nodef.mean() - 1e-6,
      f"never {r_never.mean():.4f} < always {r_nodef.mean():.4f}")

# --------------------------------------------------------------------------- #
print("7. Single invoice (n=1, no leverage) behaves like plain factoring")
p = TowerParams(n_rungs=1, face_base=100, spread_base=0.01, default_prob=0.2,
                recovery_rate=0.2, n_sims=50_000, seed=9, cure_policy="oracle")
res = simulate(p)
tw = res.tower
exp_profit = (1 - 0.2) * (100 - tw.price[0]) + 0.2 * (0.2 * 100 - tw.price[0])
check("mean profit == (1-p)·spread + p·(φF - price)",
      approx(res.profit.mean(), exp_profit, 0.3),
      f"{res.profit.mean():.4f} vs {exp_profit:.4f}")
check("no chain breaks possible without loans", not res.broke.any())

# --------------------------------------------------------------------------- #
print("8. Determinism: same seed ⇒ identical output")
a1 = simulate(TowerParams(n_sims=10_000, seed=42))
a2 = simulate(TowerParams(n_sims=10_000, seed=42))
check("reproducible", approx(a1.profit, a2.profit, 0.0))

# --------------------------------------------------------------------------- #
print("9. Leverage helps only when spread > interest cost")
# thin spread, high interest, no defaults: leverage should DESTROY value
cheap = TowerParams(n_rungs=6, ltv=0.0, spread_base=0.01, interest_rate=0.03,
                    default_prob=0.0, n_sims=5_000, seed=2)
lev = cheap.copy(ltv=0.95)
check("ltv↑ lowers profit when r>spread (negative carry)",
      simulate(lev).profit.mean() < simulate(cheap).profit.mean(),
      f"unlev {simulate(cheap).profit.mean():.3f} -> lev {simulate(lev).profit.mean():.3f}")

# --------------------------------------------------------------------------- #
print("10. Advance rate / holdback (risk transfer to the issuer)")
# alpha=1 must reproduce the legacy upside-and-downside exactly.
pf = TowerParams(n_rungs=5, ltv=0.9, default_prob=0.05, correlation=0.1,
                 n_sims=60_000, seed=21, cure_policy="oracle")
legacy = simulate(pf)
alpha1 = simulate(pf.copy(advance_rate=1.0))
check("alpha=1 == legacy (backward compatible)",
      approx(legacy.profit, alpha1.profit, 1e-9))
# lower advance: identical when everything pays, strictly less loss on defaults.
lo_a = simulate(pf.copy(advance_rate=0.7))
no_def = simulate(pf.copy(default_prob=0.0))
no_def_lo = simulate(pf.copy(default_prob=0.0, advance_rate=0.7))
check("advance rate leaves the no-default profit unchanged (upside intact)",
      approx(no_def.profit.mean(), no_def_lo.profit.mean(), 1e-6),
      f"{no_def.profit.mean():.4f} vs {no_def_lo.profit.mean():.4f}")
check("lower advance ⇒ weakly higher profit per scenario (less LGD)",
      bool(np.all(lo_a.profit >= alpha1.profit - 1e-9)),
      f"min margin {np.min(lo_a.profit - alpha1.profit):.4f}, mean gain "
      f"{(lo_a.profit - alpha1.profit).mean():.4f}")
check("lower advance ⇒ less equity committed",
      lo_a.equity_committed.mean() < alpha1.equity_committed.mean(),
      f"{alpha1.equity_committed.mean():.2f} -> {lo_a.equity_committed.mean():.2f}")
# skin in the game lowers realised default frequency.
from leverage_sim.model import build_tower, simulate_defaults
skin = pf.copy(advance_rate=0.6, skin_elasticity=0.5)
tw = build_tower(skin)
D = simulate_defaults(tw, np.random.default_rng(1))
check("skin_elasticity lowers the effective default rate",
      D.mean() < pf.default_prob - 1e-3,
      f"p_eff≈{D.mean():.4f} < p_base={pf.default_prob}")

print("11. simulate_all_policies matches per-policy simulate")
allp = simulate_all_policies(pf)
for pol in ("never", "always", "oracle"):
    single = simulate(pf.copy(cure_policy=pol))
    check(f"shared-draw '{pol}' == individual simulate",
          approx(allp[pol].profit, single.profit, 1e-9))

print("\n12. Benchmark: 300k paths, deep tower")
p = TowerParams(n_rungs=8, n_sims=300_000, correlation=0.1, cure_policy="oracle")
t0 = time.time()
res = simulate(p)
dt = time.time() - t0
print(f"  300k × 8 rungs, oracle: {dt:.2f}s  "
      f"(mean ROE {np.nanmean(res.roe)*100:.3f}%, P(break) {res.broke.mean()*100:.2f}%)")
check("300k run completes < 10s", dt < 10.0, f"{dt:.2f}s")

# --------------------------------------------------------------------------- #
print()
if FAILED:
    print(f"❌ {len(FAILED)} check(s) FAILED: {FAILED}")
    sys.exit(1)
print("✅ all checks passed")
