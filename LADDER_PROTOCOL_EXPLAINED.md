# The Ladder — how Zetlar Yield lends, borrows, and compounds

*A precise walkthrough of the backend structured-product engine (`backend/apps/fund/`,
PR #59 "Zetlar Yield"), written against the actual code: `engine.py`, `models.py`,
`services.py`, and `docs/13-structured-product.md`.*

---

## 0. One sentence

Two pools of capital — a **senior** debt tranche and a **junior** first-loss equity
tranche — are stacked into a ladder, the combined money is lent out across **many
short-dated invoices at once**, the spread those invoices pay is split down a
**waterfall** (senior gets a capped coupon, junior keeps the levered remainder),
and because the invoices are only ~60 days long the capital **recycles ~6× a year**,
so the junior's per-cycle return **compounds** into its headline APY.

---

## 1. The reframe: a ladder, not a tower

The naïve way to lever invoice financing is a **re-hypothecation tower**: buy an
invoice → tokenize it → pledge the token → borrow against it → buy the *next*
invoice → repeat. Serial leverage. It is fragile because it **concentrates** risk —
every rung depends on the rung below, so one default low in the stack cascades up
and unwinds everything above it. Serial dependency behaves exactly like correlation,
and correlation is what multiplies the probability of ruin.

The ladder keeps the **same gearing** but takes it from the **capital structure**
instead of from re-pledging the same asset. Senior debt funds junior equity; the
combined capital buys *many parallel invoices*. Idiosyncratic default is now
**diversified across ~50 independent names** instead of **cascaded down a chain**.

```
  TOWER (serial — concentrates)            LADDER / PARALLEL POOL (diversifies)
  ─────────────────────────────           ────────────────────────────────────
  inv₁ ─pledge→ borrow ─buy→ inv₂          ┌─ inv₁ inv₂ inv₃ … inv₅₀ ─┐
              └pledge→ borrow ─buy→ inv₃   │  one book, 50 names       │
   one default here…                       │  funded by senior debt    │
        ↓ cascades up the whole chain      │  + junior equity          │
   = margin spiral                         └───────────────────────────┘
                                            one default ≈ 2% of book, absorbed
                                            by junior, no cascade
```

> **The identity that matters** (`engine.deployed()` / `compute_economics()`):
> `leverage = (senior + junior) / junior`. A 5× book over 1× of equity is 5× gearing
> *either way*. What changes is **where the risk goes** — same leverage, opposite tail.

This is exactly how real **receivables / ABS funds** are built: senior notes over a
first-loss equity strip over a diversified collateral pool. Textbook private credit,
put on-chain.

---

## 2. The three rungs of the ladder (the capital stack)

Loss is absorbed **bottom-up**; return is paid **top-down minus what's senior to you**.

| Rung | Who | On-chain form | Absorbs loss | Return | Seeded |
| --- | --- | --- | --- | --- | --- |
| **Senior / protected** | Banks, treasuries | **XLS-65 vault** + vault-share MPT | **last** | capped coupon | **400,000** @ **10% APR** |
| **Junior / equity** | Zetlar GP + on-chain LPs | **JUNIOR MPT (XLS-33)**; their USD *is* the **XLS-66 cover** | **second** | levered, uncapped residual | **100,000** @ **~19% APR** |
| **Exporter holdback** | the financed exporter | `Invoice.advance_rate` (advance 90%, hold 10%) | **first** (per invoice) | n/a — their retained slice | 10% holdback |

- The **exporter holdback** is first loss *on each single invoice*: advancing only
  90% means the exporter's un-advanced 10% takes the first hit on *that* invoice
  before any pool capital is touched.
- The **junior** is first loss *across the whole pool* — it is **paid to absorb the
  tail**.
- The **senior** is impaired only after the holdback **and** the entire junior
  tranche are gone.

`StructuredPool` (models.py) holds the knobs Zetlar controls:
`target_leverage=5.00`, `senior_coupon_apr=0.10`, `gross_spread_apr=0.18`,
`mgmt_fee_apr=0.02`, `advance_rate=0.90`, `base_default_prob=0.01`,
`recovery_rate=0.20`, `correlation=0.05`, `cycle_days=60`, `avg_invoice_face=10000`.

---

## 3. The flow: lending → borrowing → the book

**(a) Junior LP lends the first-loss equity.**
A junior investor commits USD. On-chain that USD is deposited as the **XLS-66 broker
cover** (`services.loan_broker_cover_deposit`) — it literally *is* the first-loss
buffer — and they receive a **JUNIOR MPT** (XLS-33) as their claim (1 token = 1 USD
committed). Modelled by `JuniorLender` rows.

**(b) Senior LP lends the debt.**
A senior investor deposits USD into the **XLS-65 single-asset vault**
(`vault_deposit`) and holds the **vault share MPT**. This is the cheap, protected
capital.

**(c) The leverage cap is set on the ledger, not in Python.**
Target leverage 5× ⇒ a junior unit supports 4 senior units ⇒ minimum cover = 1/4 =
**25%**. `seed_demo` computes `cover_rate_minimum = 100000 / (target_leverage − 1)`
and sets it on the XLS-66 broker (`create_loan_broker`). From then on **the protocol
itself rejects** any loan that would push debt past 4× the posted cover. The ceiling
is the amendment, not a guard clause — when `run_engine()` originates enough advances
to hit it, the next `LoanSet` fails and the batch stops cleanly. *That rejection is
the cap.*

```
  JUNIOR MPT (XLS-33)        XLS-66 broker cover        XLS-65 vault
  ──────────────────        ───────────────────        ────────────
  1 token = 1 USD  ─same USD─►  100,000 first-loss  ─caps─►  400,000 senior
  committed (claim)             cover_rate_min 25%           deployed (debt)
                                ⇒ debt ≤ 4× cover ⇒ 500,000 book = 5× over junior
```

**(d) Borrowing = originating the diversified book.**
`run_engine()` runs the **XLS-66 `LoanSet` origination loop** (`services.create_loan`):
the combined 500,000 is lent out as ~50 invoice advances (avg ticket 10k), each at a
90% advance rate, each ~60 days. From the *exporter's* side this is borrowing against
a receivable; from the *fund's* side it is deploying senior debt + junior equity into
a parallel book. Each advance also tokenizes the receivable (`create_invoice_token` /
`mint_receivable_token`, XLS-33) and can pledge a fraction as collateral
(`apps/invoices/collateral.py`, MPT-in-escrow). Every origination is a real
`tesSUCCESS` transaction; the run is recorded as an `EngineRun` row.

---

## 4. The waterfall: how one ~60-day cycle splits the money

This is `engine.compute_economics()` — Decimal-in, Decimal-out, expected value:

```
   gross spread on the whole book        book × gross_spread_apr × cycle/360
      − management fee                    book × mgmt_fee_apr × …            → Zetlar
      − senior coupon (CAPPED)            deployed_senior × senior_coupon_apr × …  → senior
      − expected credit loss              book × base_default_prob × LGD
      ─────────────────────────────
      = junior residual (UNCAPPED)        whatever's left                    → junior
```

where **LGD** (loss given default) `= advance_rate − recovery_rate = 0.90 − 0.20 =
0.70` per $1 of defaulted face (we lose the 90% advanced, recover 20%, and never paid
the 10% holdback).

### Worked numbers (the seeded 5× book)

| Waterfall line — one 60-day cycle | USD | How |
| --- | ---: | --- |
| Gross spread income | **15,000.00** | 500,000 × 0.18 × 60/360 |
| − Management fee (Zetlar) | −1,666.67 | 500,000 × 0.02 × 60/360 |
| − Senior coupon (capped) | −6,666.67 | 400,000 × 0.10 × 60/360 |
| − Expected credit loss | −3,500.00 | 500,000 × 0.01 × 0.70 |
| **= Junior residual** | **3,166.66** | the remainder |
| Junior ROE / cycle | **3.17%** | 3,166.66 / 100,000 |
| **Junior APR** | **~19%** | 3.17% × (360/60) |
| **Senior APR** | **10%** | the capped coupon |

Losses climb the *other* way: exporter holdback (per invoice) → junior equity (pool)
→ senior coupon, then senior principal. The junior earns the **whole book's** spread
on a base 5× its own capital and pays the senior a coupon out of it — that is the
leverage, expressed as a **funding cost**, not a re-pledge.

**Positive-carry guard** (`compute_economics`): leverage only *adds* value while
`gross_spread_apr > senior_coupon_apr + mgmt_fee_apr` (here 18% > 12%). If the spread
can't clear the senior coupon + fees, leverage destroys value and the engine flags
`carry_positive = False`.

---

## 5. The cycle: how recycling keeps making money

The invoices are **short** (~60 days). When a buyer pays at maturity, that capital is
**freed and immediately redeployed** into the next batch of invoices. So the 3.17%
earned per cycle is not earned once a year — it is earned **~6 times a year**
(`cycles_per_year = 360 / 60 = 6`), and the freed capital compounds:

```
   day 0      day 60     day 120    day 180   …
   ┌─────┐    ┌─────┐    ┌─────┐    ┌─────┐
   │ lend│──► │repaid│─► │ lend │─► │repaid│ ─►  …  6 cycles / year
   │ 500k│    │+3.17%│   │ 500k+│   │+3.17%│
   └─────┘    └─────┘    └─────┘    └─────┘
        ▲__________________________________│  freed capital recycles
```

`engine.compute_economics()`:

```python
junior_apr = junior_roe_cycle * cycles_per_year                       # ~19%  (simple)
junior_apy = (1 + junior_roe_cycle) ** cycles_per_year − 1            # ~20.6% (compounded)
```

That recycling loop is what the dashboard's "**capital recycling**" ring visualizes:
*each dollar finances several invoices a year.* The engine of return is **velocity ×
spread × leverage** — short tenor lets the same equity capture the spread again and
again, and the senior coupon stays fixed while it does, so every extra turn drops
straight to the junior.

---

## 6. The honesty layer: why this isn't a free lunch

Leverage on first-loss equity has a real tail, and the engine reports it instead of
hiding it. `engine.monte_carlo_tail()` runs a **one-factor Gaussian copula**
(Vasicek / CreditMetrics) over the book — pure stdlib (`statistics.NormalDist` +
`random.binomialvariate`, no numpy):

- A systemic factor `Z` per draw sets the **conditional** default rate for the cycle.
  This is what manufactures **correlation / clustering** — a bad macro draw makes many
  names default together.
- Defaults are `Binomial(n_invoices, p_conditional)`; losses hit **junior first, then
  senior**.
- It reports **CVaR** (mean of the worst 5%, not just the 5th-percentile VaR), the
  **junior wipeout probability**, and the **senior impairment probability**.

Seeded result: junior mean ≈ +3.17%/cycle, but **CVaR ≈ −11.8%/cycle** — the junior
is genuinely paid to absorb that tail. `stress_case()` shows the deterministic bad day
(defaults ×8): whether the junior is wiped and whether the senior is touched. The
guard against `correlation` (the silent killer) is **diversification + buyer
concentration caps** (`max_buyer_concentration = 0.15`).

This is what makes the senior **underwritable by a bank** (diversified, over-
collateralized, short-duration, transparent tail) and the junior **honest to a
degen** (capped −100% downside, uncapped upside, wipeout probability shown, not
asserted).

---

## 7. On-chain mapping (nothing here is a mock)

| Product layer | XRPL primitive | Code |
| --- | --- | --- |
| Senior tranche capital | **XLS-65 Single-Asset Vault** + share MPT | `vault_deposit` |
| Junior tranche claim | **`MPTokenIssuanceCreate` (XLS-33)** + authorize + mint | `create_mpt_issuance` / `send_mpt` |
| Junior capital = first loss | **`LoanBrokerCoverDeposit` (XLS-66)** | `loan_broker_cover_deposit` |
| Leverage cap (on-ledger) | **XLS-66 `cover_rate_minimum`** | `create_loan_broker` |
| Originate the book | **XLS-66 `LoanSet`** loop | `create_loan`, in `run_engine()` |
| Route a loss to junior | **`LoanBrokerCoverWithdraw`** | `loan_broker_cover_withdraw` |
| Receivable token / fractional collateral | **MPT + MPT-in-escrow (PREIMAGE-SHA-256)** | `create_invoice_token`, `escrow_mpt`, `finish/cancel_mpt_escrow` |

All primitives were smoke-tested end-to-end `tesSUCCESS` on Devnet on the source
branch. REST surface lives under `/api/fund/`.

---

## 8. TL;DR of the money machine

1. **Junior LP** posts 100k → becomes the on-chain **first-loss cover** + a JUNIOR MPT.
2. **Senior LP** posts 400k into the **vault** → cheap, protected debt.
3. The ledger caps leverage at **5×** via the cover ratio; the engine lends the
   combined **500k across ~50 invoices** (90% advances, ~60 days).
4. The book earns an **18% gross spread**; the waterfall pays Zetlar a fee, the senior
   a **capped 10%**, covers expected losses — and the **junior keeps the rest (~19%)**.
5. Invoices repay in ~60 days, capital **recycles ~6×/year**, and the junior's
   per-cycle return **compounds**.
6. The **Monte-Carlo tail** (CVaR, wipeout prob) keeps it honest — the junior is paid
   precisely because it stands in front of the senior when defaults cluster.
