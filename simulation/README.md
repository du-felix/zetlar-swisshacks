# Leveraged invoice-factoring tower — a Monte-Carlo risk model

A scientific simulation of the strategy: **buy discounted invoices, re-pledge
each one as collateral for a loan, and use the loan to buy the next invoice** —
stacking spreads with borrowed money. The question this model answers is *when
that leverage actually pays*, and *how violent the tail is when it doesn't*.

It is a from-scratch, fully-vectorised NumPy engine (≥300 000 Monte-Carlo paths
in well under a second), with a one-factor credit-correlation model, five cure
strategies, a parameter-sweep harness, and a publication-style Matplotlib
figure set behind a single CLI.

## Verify it yourself (start here)

Every number in the Zetlar pitch deck is reproducible from this engine in ~1 second:

```bash
pip install -r requirements.txt
python validate.py             # 26/26 engine identities + a 300k-path benchmark (~0.06s)
python verify_deck_metrics.py  # reproduces every deck metric: claim vs computed vs PASS/FAIL
```

`verify_deck_metrics.py` checks each headline number (senior ~10%/yr, equity ~40%/yr,
ruin <0.5%, correlation ×10, the uninsured −40% tail) against what the engine computes
under the **`ideal`** preset — the deck's operating point. Every parameter is justified
with a source in **[METRICS.md](METRICS.md)**, next to the external stats (US Census
trade data, INEGI bank-credit share, RLUSD + MXNB on XRPL).

```
simulation/
├── README.md            ← this file (the model write-up)
├── requirements.txt     ← numpy, scipy, matplotlib
├── run.py               ← CLI: report | figures | sweep | heatmap | policies
├── validate.py          ← 26 analytical-invariant checks + a benchmark
├── verify_deck_metrics.py  ← reproduces every pitch-deck metric (claim vs computed)
├── METRICS.md           ← every deck number + its source (model + external)
├── deck.py · roi.py     ← risk-analysis PDF · auditable ROI figures
└── leverage_sim/
    ├── model.py         ← TowerParams + the vectorised engine (the math)
    ├── metrics.py       ← ROE, VaR, CVaR/Expected-Shortfall, prob-of-ruin
    ├── sweeps.py        ← 1-D / 2-D parameter sweeps, policy comparison
    ├── optimize.py      ← decision-space grid search, objectives, optima
    ├── scenarios.py     ← named presets (base, conservative, aggressive, …)
    └── plots.py         ← the figures
```

## 1. The strategy

Party A invoices Party B \$100, payable in 3 months. You (the factor) buy that
receivable for \$99 — a 1 % discount, a \$1 spread if it pays. Instead of just
holding it, you re-pledge the \$99 receivable as collateral, borrow against it,
and use the proceeds to buy a *second* invoice. Repeat. Each loan funds the next
purchase, so a small slice of equity controls a tall stack ("tower") of
receivables and the spreads compound.

The catch: every invoice can default (the buyer doesn't pay), you only recover a
fraction on default, you pay interest on every loan, and a default low in the
tower can sever the financing of everything above it. The strategy turns a 1 %
business into a 3 %+ business — and a rare bad draw into a total wipe-out.

## 2. The model

### Geometry

`n` rungs (invoices), indexed `k = 0 … n-1`; rung 0 is the foundation. Rung `k`
collateralises **loan `k`** whose proceeds buy rung `k+1`, so there are `n-1`
loans (the top rung carries none).

| quantity | definition |
| --- | --- |
| face | `Fₖ = face_base · step_factorᵏ` (grow, flat, or shrink the tower) |
| spread | `sₖ = spread_base + spread_slope·k + spread_curve·k²` |
| price | `Pₖ = Fₖ (1 − sₖ)` |
| default prob | `pₖ = default_prob + default_prob_slope·k` |
| loan | `Lₖ = ltv · collateralₖ` (`collateral` = face or price; `ltv` may exceed 1) |
| repay | `repayₖ = Lₖ (1 + r)` over one tenor |

### Cash-flow accounting

All invoices share one tenor and mature together. At `t = 0` you spend `ΣPₖ` on
invoices and receive `ΣLₖ` in loans, so your **planned equity outlay** is

```
E0 = ΣPₖ − ΣLₖ
```

At maturity invoice `k` pays `Fₖ` (prob `1−pₖ`) or recovers `φ·Fₖ` (prob `pₖ`),
and every loan is due `Lₖ(1+r)`. Define the per-rung *alive contribution*
`aₖ = payoffₖ − repayₖ`. If the whole chain survives,

```
profit = Σ aₖ − E0 = Σ(payoffₖ − Pₖ) − r·ΣLₖ
```

— the sum of invoice gains/losses minus total interest. **This is the central
identity** (and `validate.py` checks it to machine precision): leverage does not
change the *sum of invoice outcomes*; it adds interest cost and shrinks the
equity base. Both effects are pure amplifiers — which is exactly why the return
and the risk both explode together.

> **Carry is everything.** With no defaults, `profit = Σ sₖFₖ − r·ΣLₖ`. Leverage
> only adds value when the spread you capture per rung **exceeds** the interest
> you pay on the loan it carries. If `r > s`, every extra rung *loses* money and
> leverage amplifies a negative carry. The model makes this regime explicit.

### Cross-default cascade & the cure decision

An **uncured default at rung `b`** severs the chain: you forfeit rung `b` and
everything above it (non-recourse — you lose those invoices but walk away from
their loans), so realised value collapses to `Σ_{k<b} aₖ`. You may instead
**cure** the default — inject capital to make the loan whole ("buy the crashed
invoice outright") — to keep the tower alive.

This is a genuine optimisation because forfeiting an upper sub-tower is **bad**
when those invoices would have paid (you throw away good spread) but **good**
when they would have defaulted too (non-recourse lets you walk from the losses).
Only loan-bearing rungs can sever the chain; a top-rung default is always
absorbed (nothing to repay, you keep the recovery).

Five cure policies are implemented and directly comparable:

| policy | rule |
| --- | --- |
| `never` | never inject; the first default liquidates the tower above |
| `always` | cure every default — identical to the **no-cascade / localized** world |
| `depth` | cure defaults only in the bottom `cure_depth` rungs |
| `ev` | cure iff the *expected* value of the sub-tower above beats the cure cost (ex-ante, no look-ahead) |
| `oracle` | perfect-foresight optimum: choose the break point that maximises realised **profit** |

`oracle` provably dominates every other policy on **profit**, per scenario
(checked in `validate.py`). Note it can sit a hair *below* `always` on mean ROE:
in loss states the oracle walks away and commits less equity, so a smaller base
amplifies the *percentage* loss even though it loses fewer dollars. Maximising
wealth (profit) is the rational objective; ROE-percentage maximisation is not.
The policy figure therefore ranks policies by mean profit.

### Risk sharing — the advance rate (holdback)

We need not pay the issuer the full price. With **advance rate** `α` we pay
`α·P` up front and hold back `(1−α)·P`:

- **If the invoice pays** we release the holdback — our keep is `F − P = sF`, the
  upside is *unchanged*.
- **If it defaults** we keep the holdback, so our loss drops from `P − φF` to
  `αP − φF`; the issuer absorbs the first `(1−α)P`.

So `α` touches only the downside and our capital outlay (`E0 = Σ αP − Σ L`). On
top of that, the holdback gives the issuer **skin in the game**, modelled as a
lower default rate `p_eff = p_base·(1 − skin_elasticity·(1−α))` (the elasticity
is an assumption you set; `0` disables it). `α = 1` reproduces the original
pay-100% behaviour exactly.

The advance rate has **two faces**, and the model is honest about both:

1. *Risk transfer (absolute).* Our loss-given-default per invoice falls, the
   issuer's at-risk holdback grows, and skin-in-the-game lowers the default
   rate. Unambiguously good for us.
2. *Leverage (relative).* Advancing less also **shrinks our equity**, so the
   same smaller loss is a larger fraction of a thinner base — mean ROE rises but
   so does ruin-on-equity. Advancing less is *also* a leverage increase, not a
   free risk cut. The freed capital only reduces portfolio risk if you hold it
   as a buffer rather than redeploy it.

### Default correlation (one-factor Gaussian copula)

Defaults are drawn from the Vasicek / CreditMetrics single-factor model:

```
Xₖ = √ρ · Z + √(1−ρ) · εₖ ,   default ⇔ Xₖ < Φ⁻¹(pₖ)
```

with `Z` a shared systemic shock and `εₖ` idiosyncratic. `ρ = 0` recovers
independent draws; `ρ > 0` makes buyers default together in a downturn. The
copula **preserves the marginal default rates** (verified empirically) while
fattening the joint tail — and the model shows correlation barely moves the mean
yet multiplies the probability of ruin.

## 3. Metrics

The headline is **return on equity committed** = `profit / (E0⁺ + cure
injections)`. Because the no-default outcome is a deterministic atom holding most
of the probability mass, the distribution is a spike plus a discrete loss tail,
so we report:

- mean / median / std ROE, with Monte-Carlo standard error;
- **P(loss)**, **P(chain breaks)**, **P(ruin)** (losing ≥ a set fraction of equity);
- **VaR** and **CVaR / Expected Shortfall** at 95 % and 99 %. CVaR uses the
  order-statistic estimator (mean of the worst `⌈(1−α)N⌉` scenarios), *not*
  `mean(x ≤ VaR)`, which degenerates on the no-default atom;
- leverage multiple, mean cure injection, and `mean ROE / |CVaR95|` as a
  STARR-style risk-adjusted ratio.

When `ltv` is pushed so high that `E0 ≤ 0` the structure is *self-funding* (you
extract cash up front); ROE is then undefined and is flagged/greyed everywhere
rather than silently plotted as “∞”.

## 4. What the model shows

Running the presets (`python run.py report --scenario …`):

- **Leverage amplifies carry both ways.** Mean ROE rises smoothly with LTV in
  the positive-carry regime, but `P(ruin)` and `P(break)` stay near zero until
  the equity base gets thin (LTV ≈ 1.03 in `base`), then jump off a cliff. The
  best risk-adjusted leverage sits right at that knee.
- **VaR lies; CVaR doesn't.** In `base`, VaR₉₅ is *positive* (+7.7 %) because
  losses occur < 5 % of the time — yet CVaR₉₅ is **−40 %**. A risk report built
  on VaR alone would call a tail-heavy book "safe".
- **Correlation is a silent killer.** Holding marginals fixed, raising `ρ` from
  0 to 0.5 leaves mean ROE unchanged and CVaR₉₅ barely moved, but multiplies
  `P(ruin)` ~10×: it shifts mass from isolated single defaults to simultaneous
  multi-defaults.
- **Curing the base usually pays; curing into a crash doesn't.** The oracle
  beats `never` by a wide margin and `always` by a little — the value of the
  cure option is concentrated in the cases where the tower above is still good.
- **`stress` is the cautionary tale:** median ROE +11 % but **mean −1 %** — it
  looks great most cycles, then a correlated crash eats every prior gain and the
  principal. Left-skew (median > mean) is present in *every* preset.

## 4b. Finding the best combination (`optimize.py`)

The optimiser searches the levers we actually control — **tower depth N,
leverage LTV, advance rate α, the spread we charge, and the cure policy** —
holding the market givens (default rate, recovery, interest, correlation, skin
elasticity) fixed. Cure policies are fanned out over a single set of default
draws per geometry, so the full grid is cheap (~20 s for the quick grid).

Because "best" is not unique, three objectives are reported side by side:
`roe_capped` (max mean ROE s.t. `P(ruin) ≤ cap`), `risk_adjusted`
(max `mean ROE / |CVaR95|`), and `profit` (max mean wealth). A configuration only
counts as **actionable** if it keeps a real equity base (≤ 20× leverage) — this
excludes the self-funding corner where ROE explodes on near-zero equity.

What the search finds (scenario `base`):

- **Ideal depth depends on debt.** At low LTV the optimum is a *deep* tower
  (N≈8): cheap leverage leaves equity headroom, so each extra rung compounds
  spread with little cascade risk. As LTV rises the ideal N *steps down* to 3
  then 2 — high leverage already supplies the gearing, and more rungs just
  multiply cascade risk. (Figure: `*_opt_idealN_vs_ltv.png`.)
- **Spread to the max, advance to the floor.** The monotone levers peg: charge
  the highest spread the market allows, advance the least the issuer will accept
  (risk transfer *and* skin-in-the-game both help). The real trade-off lives in
  the (N, LTV) plane.
- **Best risk-adjusted combo:** N=8, LTV≈0.62, α≈0.65, top spread, always-cure —
  ~69 % ROE/cycle at **0 % ruin** and CVaR95 −10 %, ~14× leverage. The Pareto
  frontier (`*_opt_pareto.png`) shows the full return-vs-tail trade and where
  each objective's optimum sits on it.

## 5. Usage

```bash
pip install -r requirements.txt          # numpy, scipy, matplotlib
python validate.py                       # 26 invariant checks + benchmark

# text risk report (≥300k paths)
python run.py report   --scenario base --sims 300000

# the full figure set → ./figures
python run.py figures  --scenario base --sims 300000

# search the decision space for the best combinations (N, LTV, advance, spread, cure)
python run.py optimize --scenario base --quick           # ~20s coarse grid
python run.py optimize --scenario base --grid-sims 50000 # full grid, finer

# compare cure policies
python run.py policies --scenario aggressive

# sweep any parameter (incl. the new advance_rate)
python run.py sweep    --scenario base --param ltv --lo 0.6 --hi 1.3 --steps 36
python run.py sweep    --scenario base --param advance_rate --lo 0.55 --hi 1.0 --steps 25

# 2-D heatmap of any summary field
python run.py heatmap  --scenario base --x ltv 0.6 1.3 28 --y correlation 0 0.4 21 --field prob_ruin

# override any parameter inline (advance rate, skin elasticity, …)
python run.py report   --scenario base --set n_rungs=8 ltv=1.05 advance_rate=0.7 skin_elasticity=0.3
```

Presets: `base`, `conservative`, `aggressive`, `shrinking` (smaller invoices,
widening spreads), `stress`, `realistic`, and **`ideal`** (the deck's operating
point — see [METRICS.md](METRICS.md)). Every `TowerParams` field is overridable via
`--set key=value`.

### As a library

```python
from leverage_sim import TowerParams, simulate, summarize, format_summary
res = simulate(TowerParams(n_rungs=6, ltv=0.95, correlation=0.1, n_sims=300_000))
print(format_summary(summarize(res)))
```

## 6. Assumptions & limitations

- **Single synchronous tenor** — all invoices mature at once, so the cure
  decision is a clean stopping problem. Staggered maturities (where an early
  default forces a cure *before* upper invoices resolve) are a natural
  extension and would make `ev`/`depth` strictly more interesting than `oracle`.
- **Non-recourse by default** — an uncured default forfeits the invoice and
  extinguishes its loan; `recourse=True` instead charges the deficiency.
- **No strategic default on *performing* loans** — you only choose whether to
  cure *actual* defaults, matching the "buy the crashed invoice" framing. The
  fully-strategic optimum (walk away from any negative-carry rung) is a strict
  upper bound on `oracle` and only differs in the already-flagged `E0 ≤ 0`
  regime.
- **Flat recovery `φ`, flat per-tenor interest `r`** — both are constants, not
  draws; stochastic recovery and a funding-cost curve are straightforward adds.
- Correlation is single-factor Gaussian (one systemic driver); richer factor
  structure or a heavier-tailed copula would only deepen the tail findings.
- **Advance-rate behaviour is assumed, not calibrated.** `skin_elasticity`
  encodes "less advance → lower default" as a linear coupling; the slope is a
  judgement, not data. With no offsetting cost, lower α always helps us, so the
  optimiser pegs α at the search-range floor — that floor is the issuer-acceptance
  limit *you* impose, not a model output. The advance rate is also a leverage
  lever (it thins equity), so its risk benefit is absolute, not on-equity.
```
