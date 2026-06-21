"""Named parameter presets used by the CLI and the figure set.

Tenor is one factoring cycle (~3 months). Interest is quoted per cycle, so
1.5%/cycle ~ 6% APR senior on-chain lending. The recurring tension is *carry*:
each levered rung earns its spread but pays ltv x interest, so leverage only
adds value when spread comfortably exceeds the borrowing cost — otherwise it
amplifies a negative carry. The presets span both regimes on purpose.
"""

from __future__ import annotations

from typing import Dict

from .model import TowerParams

# Base case: positive carry, moderate leverage. Mirrors the worked example -
# buy a ~100 invoice a couple of points under face, re-pledge it, stack a few
# rungs. Defaults 1%/cycle, 20% recovery, light systemic correlation.
BASE = TowerParams(
    n_rungs=5,
    face_base=100.0,
    step_factor=1.0,
    spread_base=0.022,
    spread_slope=0.004,      # later rungs carry a fatter spread (riskier)
    ltv=0.90,
    collateral_basis="face",
    interest_rate=0.015,     # ~1.5% per cycle (~6% APR)
    default_prob=0.01,
    default_prob_slope=0.0,
    recovery_rate=0.20,
    correlation=0.05,
    advance_rate=1.0,        # pay the issuer 100% of price by default (legacy)
    skin_elasticity=0.30,    # holdback aligns the issuer; inactive while alpha=1
    cure_policy="oracle",
    n_sims=300_000,
    seed=12345,
)

# Conservative: low leverage, shallow tower, cheaper money, fatter recovery.
CONSERVATIVE = BASE.copy(
    n_rungs=3,
    ltv=0.75,
    interest_rate=0.012,
    recovery_rate=0.30,
    correlation=0.02,
)

# Aggressive: deep tower, leverage just below the self-funding cliff, thin
# equity. High mean ROE, violent tail.
AGGRESSIVE = BASE.copy(
    n_rungs=8,
    ltv=0.97,
    spread_base=0.028,
    spread_slope=0.005,
    interest_rate=0.018,
    correlation=0.10,
)

# Shrinking tower with widening spreads ("smaller step by step, but with
# increasing spread").
SHRINKING = BASE.copy(
    n_rungs=6,
    step_factor=0.85,
    spread_base=0.020,
    spread_slope=0.012,
    ltv=0.92,
)

# Stress: high systemic correlation + elevated, rising default + thin recovery.
# Leverage here destroys value - the cautionary regime.
STRESS = BASE.copy(
    n_rungs=6,
    ltv=0.95,
    default_prob=0.025,
    default_prob_slope=0.006,
    recovery_rate=0.15,
    correlation=0.30,
)

# Realistic (research-calibrated, 2026): trade-credit insured (75% recovery on
# covered loss), pricing power on no-alternative SMBs (5%/cycle spread, net of
# dilution), low creditworthy-buyer default (0.6%) + dilution buffer, HONEST
# single-corridor asset correlation (0.12 — concentrated MX->US shares one FX /
# tariff regime), cheap senior funding, small holdback. Disciplined ~4x leverage.
REALISTIC = BASE.copy(
    recovery_rate=0.75,
    spread_base=0.05,
    default_prob=0.006,
    correlation=0.12,
    interest_rate=0.013,
    advance_rate=0.97,
    ltv=0.83,
)

# Ideal (the pitch deck's operating point): the REALISTIC asset financed with a
# ~10%/yr senior coupon — interest_rate 0.0241/cycle, since (1.0241^4 - 1) ~ 10%.
# This exact parameter set reproduces every headline metric in the deck. Verify
# with `python verify_deck_metrics.py` (the numbers) and `python validate.py`
# (the engine's 26 identities). Each value is defended with a source in METRICS.md.
IDEAL = REALISTIC.copy(interest_rate=0.0241)

PRESETS: Dict[str, TowerParams] = {
    "base": BASE,
    "conservative": CONSERVATIVE,
    "aggressive": AGGRESSIVE,
    "shrinking": SHRINKING,
    "stress": STRESS,
    "realistic": REALISTIC,
    "ideal": IDEAL,
}
