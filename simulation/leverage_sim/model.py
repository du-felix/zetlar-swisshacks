"""
Core Monte-Carlo engine for a leveraged invoice-factoring tower.

The strategy (a re-hypothecation / repo ladder)
------------------------------------------------
A factoring company buys discounted invoices and re-pledges each one as
collateral for a loan whose proceeds buy the *next* invoice, stacking spreads
with borrowed money:

    invoice_0  --collateral-->  loan_0  --funds-->  invoice_1
    invoice_1  --collateral-->  loan_1  --funds-->  invoice_2
    ...
    invoice_{n-2} --collateral--> loan_{n-2} --funds--> invoice_{n-1}

`n_rungs` invoices, `n_rungs - 1` loans. Rung 0 is the foundation (pure
equity); the top rung carries no loan.

Cash-flow accounting (the crux)
-------------------------------
All invoices share a single tenor and mature simultaneously. At t=0 you spend
`sum(price)` on invoices and receive `sum(loan)`, so your *planned* equity
outlay is

    E0 = sum(price) - sum(loan).

At maturity each invoice pays its face `F_k` (prob 1 - p_k) or a recovery
`phi * F_k` (prob p_k); each loan must be repaid `loan_k * (1 + r)`.

Define the per-rung *alive contribution*

    a_k = payoff_k - repay_k          (repay_{n-1} = 0, the top rung has no loan)

If the whole chain stays alive (you cure every default), realised maturity
value is `sum(a_k)` and

    profit = sum(a_k) - E0 = sum(payoff_k - price_k) - r * sum(loan_k),

i.e. the sum of invoice gains/losses minus total interest. This is the
**localized / no-cascade** world, and it is *identical* to running the cascade
engine with the "always cure" policy.

Cross-default cascade
---------------------
An *uncured* default at rung b severs the financing chain: you forfeit rung b
and everything above it (non-recourse - you lose those invoices but are
relieved of their loans), so realised value collapses to `sum_{k<b} a_k`.
Because forfeiting an upper sub-tower is *bad* when those invoices would have
paid but *good* when they would have defaulted too, the cure decision ("buy the
defaulted invoice outright to keep the tower alive") is a genuine optimisation.

Default correlation
-------------------
Defaults are drawn from a one-factor Gaussian copula (Vasicek / CreditMetrics):
`X_k = sqrt(rho) * Z + sqrt(1 - rho) * eps_k`, default iff `X_k < Phi^-1(p_k)`.
`rho = 0` recovers independent draws; `rho > 0` injects a shared systemic shock.

Everything is fully vectorised over `n_sims` scenarios.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Optional

import numpy as np
from scipy.stats import norm

CURE_POLICIES = ("never", "always", "oracle", "depth", "ev")
COLLATERAL_BASES = ("face", "price")


@dataclass
class TowerParams:
    """All knobs of the leveraged-tower model.

    Geometry
        n_rungs            number of invoices (loans = n_rungs - 1)
        face_base          face value of the foundation invoice F_0
        step_factor        F_k = face_base * step_factor**k
                           (>1 growing tower, <1 shrinking tower, =1 flat)
    Pricing / spread curve
        spread_base        discount captured on rung 0 (s_0); price = F*(1-s)
        spread_slope       linear term:    s_k += spread_slope * k
        spread_curve       quadratic term: s_k += spread_curve * k**2
                           (lets later, riskier rungs demand a fatter spread)
    Leverage
        ltv                loan-to-value per rung (MAY exceed 1.0)
        collateral_basis   'face' or 'price' - what the LTV is applied to
        interest_rate      r, simple interest on each loan over the tenor
    Risk sharing (advance rate / holdback)
        advance_rate       alpha in (0,1]: we pay the issuer alpha * price up
                           front and hold back (1-alpha)*price. If the invoice
                           pays we release the holdback (upside unchanged); if it
                           defaults we keep it, so the issuer absorbs the first
                           (1-alpha)*price of loss. alpha=1 == pay 100% (legacy).
        advance_rate_slope per-rung term: alpha_k = advance_rate + slope * k
        skin_elasticity    e in [0,1]: holdback gives the issuer skin in the
                           game, lowering default. p_eff = p_base*(1 - e*(1-alpha)).
                           0 = pure loss-given-default lever, no behavioural effect.
    Credit
        default_prob       base marginal default probability p_0 (at alpha=1)
        default_prob_slope p_k = default_prob + default_prob_slope * k
                           (upper rungs can be made riskier)
        recovery_rate      phi, fraction of face recovered on default
        correlation        rho, asset correlation for the one-factor copula
    Strategy
        cure_policy        'never' | 'always' | 'oracle' | 'depth' | 'ev'
        cure_depth         for 'depth': always cure defaults at rung index < d
        recourse           if True, eat the deficiency on the break rung
    Monte-Carlo
        n_sims             number of scenarios (>= 300_000 for headline runs)
        seed               RNG seed
    """

    n_rungs: int = 5
    face_base: float = 100.0
    step_factor: float = 1.0

    spread_base: float = 0.01
    spread_slope: float = 0.0
    spread_curve: float = 0.0

    ltv: float = 0.90
    collateral_basis: str = "face"
    interest_rate: float = 0.02

    advance_rate: float = 1.0
    advance_rate_slope: float = 0.0
    skin_elasticity: float = 0.0

    default_prob: float = 0.01
    default_prob_slope: float = 0.0
    recovery_rate: float = 0.20
    correlation: float = 0.0

    cure_policy: str = "oracle"
    cure_depth: int = 1
    recourse: bool = False

    n_sims: int = 300_000
    seed: int = 12345

    def __post_init__(self) -> None:
        if self.n_rungs < 1:
            raise ValueError("n_rungs must be >= 1")
        if self.cure_policy not in CURE_POLICIES:
            raise ValueError(f"cure_policy must be one of {CURE_POLICIES}")
        if self.collateral_basis not in COLLATERAL_BASES:
            raise ValueError(f"collateral_basis must be one of {COLLATERAL_BASES}")
        if not (0.0 <= self.correlation < 1.0):
            raise ValueError("correlation must be in [0, 1)")
        if not (0.0 <= self.recovery_rate <= 1.0):
            raise ValueError("recovery_rate must be in [0, 1]")
        if not (0.0 < self.advance_rate <= 1.0):
            raise ValueError("advance_rate must be in (0, 1]")
        if not (0.0 <= self.skin_elasticity <= 1.0):
            raise ValueError("skin_elasticity must be in [0, 1]")

    def copy(self, **changes) -> "TowerParams":
        d = asdict(self)
        d.update(changes)
        return TowerParams(**d)


# --------------------------------------------------------------------------- #
#  Deterministic tower geometry
# --------------------------------------------------------------------------- #
@dataclass
class Tower:
    """Deterministic per-rung arrays derived from :class:`TowerParams`."""

    face: np.ndarray          # F_k
    spread: np.ndarray        # s_k
    price: np.ndarray         # P_k = F_k (1 - s_k)
    advance: np.ndarray       # alpha_k * P_k, cash we pay the issuer up front
    net_pay: np.ndarray       # F_k - (1-alpha_k) P_k, our net inflow if it PAYS
    pdef: np.ndarray          # p_k effective marginal default probability
    loan: np.ndarray          # L_k (0 for the top rung)
    repay: np.ndarray         # L_k (1 + r)
    cure_cost: np.ndarray     # max(0, repay_k - phi F_k) out-of-pocket to cure
    a_cure: np.ndarray        # phi F_k - repay_k, contribution of a cured default
    e0: float                 # planned t=0 equity outlay = sum(advance) - sum(loan)
    notional: float           # sum(face)
    params: TowerParams


def build_tower(p: TowerParams) -> Tower:
    k = np.arange(p.n_rungs, dtype=float)
    face = p.face_base * np.power(p.step_factor, k)
    spread = np.clip(
        p.spread_base + p.spread_slope * k + p.spread_curve * k * k, 0.0, 0.95
    )
    price = face * (1.0 - spread)

    # advance rate / holdback: pay alpha*price now, keep (1-alpha)*price as a
    # first-loss buffer the issuer forfeits on default.
    alpha = np.clip(p.advance_rate + p.advance_rate_slope * k, 0.0, 1.0)
    advance = alpha * price
    net_pay = face - (1.0 - alpha) * price        # inflow if the invoice pays

    # skin in the game: more holdback (lower alpha) lowers the default rate.
    pdef0 = np.clip(p.default_prob + p.default_prob_slope * k, 0.0, 1.0)
    pdef = np.clip(pdef0 * (1.0 - p.skin_elasticity * (1.0 - alpha)), 0.0, 1.0)

    basis = face if p.collateral_basis == "face" else price
    loan = p.ltv * basis
    loan[-1] = 0.0                       # top rung funds nothing -> no loan
    repay = loan * (1.0 + p.interest_rate)

    cure_cost = np.maximum(0.0, repay - p.recovery_rate * face)
    a_cure = p.recovery_rate * face - repay

    e0 = float(advance.sum() - loan.sum())
    return Tower(
        face=face,
        spread=spread,
        price=price,
        advance=advance,
        net_pay=net_pay,
        pdef=pdef,
        loan=loan,
        repay=repay,
        cure_cost=cure_cost,
        a_cure=a_cure,
        e0=e0,
        notional=float(face.sum()),
        params=p,
    )


# --------------------------------------------------------------------------- #
#  Default draws (one-factor Gaussian copula)
# --------------------------------------------------------------------------- #
def simulate_defaults(tower: Tower, rng: np.random.Generator) -> np.ndarray:
    """Return a boolean (n_sims, n_rungs) default matrix."""
    p = tower.params
    m, n = p.n_sims, p.n_rungs
    thr = norm.ppf(tower.pdef)                      # (n,)

    if p.correlation <= 0.0:
        u = rng.random((m, n))
        return u < tower.pdef[None, :]

    rho = p.correlation
    z = rng.standard_normal(m)                      # systemic factor (m,)
    eps = rng.standard_normal((m, n))               # idiosyncratic (m, n)
    x = np.sqrt(rho) * z[:, None] + np.sqrt(1.0 - rho) * eps
    return x < thr[None, :]


# --------------------------------------------------------------------------- #
#  Cure policy -> break index
# --------------------------------------------------------------------------- #
def _first_true(mask: np.ndarray, n: int) -> np.ndarray:
    """Index of the first True per row; `n` if the row is all False."""
    has = mask.any(axis=1)
    idx = np.argmax(mask, axis=1)            # 0 when all-False, fixed up below
    return np.where(has, idx, n)


def _ev_cure_mask(tower: Tower) -> np.ndarray:
    """Boolean (n,) - rungs whose defaults the myopic EV policy chooses to cure.

    Cure rung k iff continuing is worth more than breaking, i.e.
        a_cure_k + E[sum_{j>k} a_j] > 0
    using *model expectations* (no peeking at realised defaults above).
    """
    p = tower.params
    exp_payoff = (1.0 - tower.pdef) * tower.face + tower.pdef * p.recovery_rate * tower.face
    exp_a = exp_payoff - tower.repay                     # E[a_j]
    ev_above = np.cumsum(exp_a[::-1])[::-1]              # sum_{j>=k} E[a_j]
    ev_strictly_above = ev_above - exp_a                # sum_{j>k} E[a_j]
    return (tower.a_cure + ev_strictly_above) > 0.0


def break_index(tower: Tower, default: np.ndarray) -> np.ndarray:
    """Per-scenario break index `b` in [0, n]: rungs b..n-1 are forfeited.

    `b == n` means the chain never breaks (every default was cured).
    """
    p = tower.params
    m, n = default.shape
    arange_n = np.arange(n)

    # Only a rung with an actual loan can be defaulted-on and sever the chain.
    # The top rung carries no loan; ltv=0 leaves every rung loan-free. Defaults
    # on such rungs are always absorbed (you keep the recovery, nothing to repay).
    has_loan = tower.loan > 0.0                          # (n,)
    breakable_default = default & has_loan[None, :]

    if p.cure_policy == "always":
        return np.full(m, n, dtype=np.int64)

    if p.cure_policy == "never":
        return _first_true(breakable_default, n)

    if p.cure_policy == "depth":
        breakable = breakable_default & (arange_n[None, :] >= p.cure_depth)
        return _first_true(breakable, n)

    if p.cure_policy == "ev":
        cure_mask = _ev_cure_mask(tower)                 # (n,)
        breakable = breakable_default & (~cure_mask)[None, :]
        return _first_true(breakable, n)

    # oracle: pick the break point maximising realised value (perfect foresight),
    # choosing among the loan-bearing rungs that actually defaulted, plus "cure all".
    a = _alive_contrib(tower, default)                   # (m, n)
    prefix = np.empty((m, n + 1))
    prefix[:, 0] = 0.0
    np.cumsum(a, axis=1, out=prefix[:, 1:])              # prefix[:, b] = sum_{k<b} a_k
    cand = np.where(breakable_default, prefix[:, :n], -np.inf)  # break at a loan default
    cand_full = prefix[:, n][:, None]                    # never break (cure all)
    allcand = np.concatenate([cand, cand_full], axis=1)  # columns 0..n
    return np.argmax(allcand, axis=1).astype(np.int64)


# --------------------------------------------------------------------------- #
#  Realised P&L
# --------------------------------------------------------------------------- #
def _alive_contrib(tower: Tower, default: np.ndarray) -> np.ndarray:
    """a_k = payoff_k - repay_k for every rung, assuming it stays alive.

    If the invoice pays we keep net_pay = F - (1-alpha)P (we release the
    holdback); if it defaults we keep the recovery phi*F and the holdback (the
    advance we already paid is sunk in E0).
    """
    p = tower.params
    payoff = np.where(default, p.recovery_rate * tower.face, tower.net_pay)
    return payoff - tower.repay[None, :]


@dataclass
class Result:
    """Per-scenario simulation output (all arrays length n_sims)."""

    profit: np.ndarray
    roe: np.ndarray                 # profit / equity_committed (NaN if E0<=0)
    return_on_notional: np.ndarray  # profit / sum(face)
    equity_committed: np.ndarray    # max(E0, 0) + cure injections
    cure_injection: np.ndarray      # out-of-pocket spent curing
    n_defaults: np.ndarray
    broke: np.ndarray               # chain severed (b < n)
    break_idx: np.ndarray
    tower: Tower
    e0_nonpositive: bool            # True => self-funding regime, ROE undefined

    @property
    def params(self) -> TowerParams:
        return self.tower.params


def _assemble_result(tower: Tower, default: np.ndarray, b: np.ndarray) -> Result:
    """Build a :class:`Result` from a tower, default draws and a break index."""
    p = tower.params
    m, n = default.shape
    a = _alive_contrib(tower, default)                   # (m, n)

    prefix = np.empty((m, n + 1))
    prefix[:, 0] = 0.0
    np.cumsum(a, axis=1, out=prefix[:, 1:])
    realised = prefix[np.arange(m), b]                   # sum_{k<b} a_k

    # recourse: if the chain breaks (b<n) you additionally eat the deficiency
    # on the break rung instead of walking away non-recourse.
    if p.recourse:
        broke = b < n
        bb = np.where(broke, b, 0)
        deficiency = np.where(broke, tower.a_cure[bb], 0.0)  # a_cure_b <= 0
        realised = realised + deficiency

    profit = realised - tower.e0

    # equity committed = planned outlay (floored at 0) + realised cure injections
    below_break = np.arange(n)[None, :] < b[:, None]
    cured = default & below_break
    cure_injection = (cured * tower.cure_cost[None, :]).sum(axis=1)
    equity_committed = max(tower.e0, 0.0) + cure_injection

    with np.errstate(divide="ignore", invalid="ignore"):
        roe = np.where(equity_committed > 1e-9, profit / equity_committed, np.nan)
    return_on_notional = profit / tower.notional

    return Result(
        profit=profit,
        roe=roe,
        return_on_notional=return_on_notional,
        equity_committed=equity_committed,
        cure_injection=cure_injection,
        n_defaults=default.sum(axis=1).astype(np.int64),
        broke=(b < n),
        break_idx=b,
        tower=tower,
        e0_nonpositive=bool(tower.e0 <= 1e-9),
    )


def simulate(p: TowerParams, rng: Optional[np.random.Generator] = None) -> Result:
    """Run the full Monte-Carlo for one parameter set."""
    if rng is None:
        rng = np.random.default_rng(p.seed)
    tower = build_tower(p)
    default = simulate_defaults(tower, rng)              # (m, n)
    b = break_index(tower, default)                      # (m,)
    return _assemble_result(tower, default, b)


def simulate_all_policies(
    p: TowerParams,
    policies=CURE_POLICIES,
    rng: Optional[np.random.Generator] = None,
) -> dict:
    """Evaluate several cure policies on ONE set of default draws.

    The geometry and the random defaults are shared, so this is far cheaper than
    calling :func:`simulate` once per policy. Returns {policy: Result}.
    """
    if rng is None:
        rng = np.random.default_rng(p.seed)
    tower = build_tower(p)
    default = simulate_defaults(tower, rng)
    out = {}
    for pol in policies:
        # break_index reads the policy off the tower's params; rebuild a light
        # view with the right policy (geometry is identical, so reuse `tower`).
        tower_pol = build_tower(p.copy(cure_policy=pol)) if pol != p.cure_policy else tower
        b = break_index(tower_pol, default)
        out[pol] = _assemble_result(tower_pol, default, b)
    return out
