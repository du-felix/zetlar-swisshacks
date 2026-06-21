# 13 · Structured Product — "Zetlar Yield"

A tranched, evergreen, diversified credit fund built on top of the existing Zetlar
stack (**XLS-65 vault + XLS-66 lending + AMM FX**). It lives in
`backend/apps/fund/` and adds zero new ledger primitives beyond what the base
product already runs — it just *arranges* them into a capital structure. The base
product (`apps/invoices/`) is unchanged.

## 1. The idea in one paragraph

The same invoice-financing book that funds a single exporter advance is also a
portfolio: dozens of short-dated, over-collateralised US-buyer receivables, paying
a spread, rolling every ~60 days. **Zetlar Yield** wraps that book in a two-tranche
waterfall — a **senior** (protected, capped coupon) slice for institutions and a
**junior** (first-loss, levered, uncapped) slice for risk-seeking on-chain LPs —
so the *same* product is attractive to two very different investors at once. The
senior gets a bank-like coupon over a diversified, over-collateralised base; the
junior earns the whole pool's spread on a base several times its own capital. The
vault is the senior debt; the XLS-66 cover is the junior equity; an MPT tokenizes
the junior claim; the leverage is the cover ratio. All on Devnet, all live.

## 2. The reframe (the *why* — read this first)

The original instinct was a **re-hypothecation tower**: buy an invoice → tokenize
it → pledge the token → borrow against it → buy the *next* invoice → repeat.
Serial leverage. It looks clever and it is **fragile**, for one structural reason:
it **concentrates** risk. Each rung depends on the rung below it; a single default
low in the stack cascades upward and unwinds every rung above. **Serial dependency
behaves exactly like correlation** — and the project's own Monte-Carlo
(`simulation/`) shows correlation is what multiplies the probability of ruin
(~10× in the leveraged-tower runs). You are not diversified; you are one bad
invoice away from a margin spiral.

The redesign **keeps the same leverage but takes it from the capital structure
instead of from re-pledging the same asset.** Senior debt funds junior equity; the
combined capital buys *many parallel invoices* at once. Idiosyncratic default risk
is now **diversified across the pool** rather than **cascaded down a chain**.

> **The identity that matters:** `leverage = (senior + junior) / junior` is
> *mathematically the same gearing* as the tower — a 5× book over 1× of equity is
> 5× either way. What changes is **where the risk goes**. A parallel pool
> *diversifies* idiosyncratic defaults (50 independent names, one default ≈ 1/50 of
> the book). A serial tower *concentrates* them (one default unwinds the chain).
> Same leverage; opposite tail.

```
  RE-HYPOTHECATION TOWER (serial — concentrates)      PARALLEL POOL (diversified)
  ───────────────────────────────────────────        ──────────────────────────────
   invoice₁ ─pledge→ borrow ─buy→ invoice₂            ┌── inv₁  inv₂  inv₃ … inv₅₀ ──┐
                       │                               │   one book, 50 names        │
                     pledge→ borrow ─buy→ invoice₃     │   funded by                 │
                       │                               │   senior debt + junior eq.  │
                  one default here…                    └─────────────────────────────┘
                       ↓                                one default = ~2% of the book,
              …cascades up the whole chain              absorbed by junior, no cascade
```

This is exactly how real **receivables / ABS funds** are built — senior notes over
a first-loss equity strip over a diversified collateral pool — which is precisely
what makes the structure **underwritable by an institution**. We are not inventing
exotic DeFi; we are putting a textbook private-credit fund on-chain.

## 3. The capital stack (the waterfall)

Three layers absorb loss **bottom-up**. The two on-chain tranches are tokenized;
the bottom layer is per-invoice.

| Layer | Who | On-chain form | Loss order | Return profile | Seeded target |
| ----- | --- | ------------- | ---------- | -------------- | ------------- |
| **Senior / protected** | Banks, hedge funds, stablecoin treasuries | XLS-65 vault **share MPT** | **last** (only after holdback **and** junior are gone) | Capped, protected coupon | ~**8–12% APR** (10% seeded) |
| **Junior / equity** | Zetlar GP + risk-seeking on-chain LPs | **JUNIOR MPT (XLS-33)**; their USD **is** the XLS-66 broker **cover** | **second** | Levered, asymmetric, **uncapped** residual; real wipeout risk | ~**19% APR** seeded |
| **Exporter holdback** | The financed exporter | `Invoice.advance_rate` (pay e.g. 90%, hold 10%) | **first** (per single invoice) | n/a — it's their own retained slice | 10% holdback (90% advance) |

The holdback is **first loss on each individual invoice**: if a buyer pays only
partially, the exporter's un-advanced 10% absorbs the first hit on *that* invoice
before any pool capital is touched. Above it, the junior is first loss **across the
pool**, and the senior is protected behind the junior's thickness.

**The per-cycle waterfall (one ~60-day book):**

```
   gross spread on the whole book          (book × gross_spread_apr × cycle/360)
        − management fee                    (book × mgmt_fee_apr × …)            → Zetlar
        − senior coupon (CAPPED)            (deployed_senior × senior_coupon_apr × …) → senior
        − credit losses                     hit JUNIOR first, then SENIOR
        ─────────────────────────────────
        = junior residual (UNCAPPED)        whatever's left → junior keeps it
```

Losses climb the stack the other way: exporter holdback (per invoice) → junior
equity (pool) → senior coupon then senior principal (pool). Senior is impaired
only once the holdback **and** the entire junior tranche are exhausted.

This is `compute_economics()` / `stress_case()` / `monte_carlo_tail()` in
[`apps/fund/engine.py`](../backend/apps/fund/engine.py) — Decimal-in, Decimal-out,
no numpy (the tail uses `statistics.NormalDist` + `random.binomialvariate`).

### Worked numbers (the seeded config)

Config (`StructuredPool` defaults, set by `seed_demo`): senior **400,000**, junior
**100,000**, target leverage **5×** → book **500,000**; gross spread **18% APR**,
senior coupon **10% APR**, mgmt fee **2% APR**; advance rate **90%**, base default
**1%**, recovery **20%**; cycle **60 days**; avg ticket **10,000** → **~50 names**.

| Waterfall line (one 60-day cycle) | Amount (USD) | How |
| --------------------------------- | -----------: | --- |
| Gross spread income | **15,000.00** | 500,000 × 0.18 × 60/360 |
| − Management fee (Zetlar) | −1,666.67 | 500,000 × 0.02 × 60/360 |
| − Senior coupon (capped) | −6,666.67 | 400,000 × 0.10 × 60/360 |
| − Expected credit loss | −3,500.00 | 500,000 × 0.01 × (0.90 − 0.20) |
| **= Junior residual** | **3,166.66** | the remainder |
| Junior ROE / cycle | **3.17%** | 3,166.66 / 100,000 |
| **Junior APR** | **~19%** | 3.17% × (360/60) |
| **Senior APR** | **10%** | the capped coupon |

Loss-given-default is `advance_rate − recovery_rate = 0.90 − 0.20 = 0.70` per $1 of
defaulted face: we're out the 90% advanced, recover 20%, and the 10% holdback was
money we never paid. The junior carries the whole book's spread and pays the senior
its coupon out of it — that's the leverage, expressed as a **funding cost**, not a
re-pledge.

## 4. Why each side bites

**Senior / institutional investor — why a bank buys this**

- **Diversified, not concentrated** — ~50 independent short-dated names, not one
  levered chain. One default is ~2% of the book, absorbed below them.
- **Over-collateralised** — every invoice is advanced at 90%, so there's a 10%
  per-name holdback before pool capital is even at risk.
- **Short duration** — ~60-day receivables; capital recycles, low rate/duration
  exposure.
- **Transparent risk engine** — the underwriting (the [risk
  engine](10-risk-engine.md)) and the tail (CVaR, wipeout prob) are computed and
  shown, not asserted.
- **Junior thickness = their attachment point** — the junior is a synthetic credit
  rating: 100k of first loss under 400k senior means defaults must exceed ~20% of
  *gross* exposure (after spread + holdback) before the senior is touched. They can
  size their coupon to that attachment.

**Junior / on-chain investor — why a degen buys this**

- **Earns the whole pool's spread** on a base several times their own capital
  (5× here), **minus the senior coupon they pay** for that leverage. The gross
  spread runs on 500k; they put up 100k.
- **Asymmetric** — capped downside at −100% of *their* equity, uncapped upside as
  the spread or leverage rises. ~19% APR seeded vs. the senior's 10%.
- **First loss** — they are paid to absorb the tail. That's the deal, and it's
  honest: the UI shows their wipeout probability and CVaR, not just the headline.

## 5. On-chain mapping

Nothing here is a mock. Each product layer is a real ledger object, and every
primitive was smoke-tested end-to-end on Devnet (MPT issuance, cover deposit, MPT
mint, and advance origination all returned `tesSUCCESS`).

| Product layer | XRPL primitive | Where |
| ------------- | -------------- | ----- |
| Senior tranche capital | **XLS-65 Single-Asset Vault** + vault **share MPT** | already exists (`vault_deposit`) |
| Junior tranche claim | **`MPTokenIssuanceCreate` (XLS-33)** + `authorize_mpt` + mint | `create_mpt_issuance` / `send_mpt` |
| Junior capital = first loss | **`LoanBrokerCoverDeposit` (XLS-66 cover)** | `loan_broker_cover_deposit` |
| **Leverage cap** | **XLS-66 `cover_rate_minimum`**, set from target leverage | `create_loan_broker` |
| The engine (originate the book) | **XLS-66 `LoanSet`** origination loop | `create_loan`, in `run_engine()` |
| Loss routed to junior, not senior | **`LoanBrokerCoverWithdraw`** (pull an absorbed loss out of cover) | `loan_broker_cover_withdraw` |

**The leverage cap, enforced on-ledger.** Target leverage 5× ⇒ a junior unit
supports 4 senior units ⇒ minimum cover = 1/4 = **25%**. `seed_demo` computes
`cover_rate_minimum = 100000 / (target_leverage − 1) = 25000` (in 1/10-bps; 25%)
and sets it on the broker. From then on, XLS-66 itself **rejects** any loan that
would push debt past 4× the posted cover. The leverage ceiling is not a Python
check — it's the protocol. When `run_engine()` originates enough advances to hit
it, the `LoanSet` fails and the batch stops cleanly. That rejection *is* the cap.

```
   JUNIOR MPT (XLS-33)            XLS-66 broker cover            XLS-65 vault
   ─────────────────             ──────────────────             ────────────
   1 token = 1 USD   ──same USD──►  100,000 first-loss   ──caps──►  400,000 senior
   committed (claim)                cover_rate_minimum 25%          deployed (debt)
                                    ⇒ debt ≤ 4× cover ⇒ 500,000 book = 5× over junior
```

## 5b. Asset side — tokenized receivables + fractional share collateral

Sections 3–5 describe the *liability* side (who funds the book, in what order of
loss). This is the *asset* side: how a single receivable is pledged into the pool.

Instead of handing the **whole** invoice to the lender, the originator **tokenizes
the receivable into shares** (its own XLS-33 MPT) and **escrows only a fraction of
those shares as collateral — keeping the rest** as retained interest. That retained
slice is skin-in-the-game expressed *as shares* rather than as a holdback
percentage; it is the same first-loss idea as the advance-rate holdback, made into
a transferable on-ledger claim. The escrow is conditional (a PREIMAGE-SHA-256
crypto-condition), giving two clean outcomes:

```
   Receivable ─tokenize→ 100 shares ─┬─ escrow 80 → POOL  (collateral)
                                     └─ keep   20 → EXPORTER (retained interest)

   REPAY   → after the lock window, the EXPORTER CANCELS the escrow → reclaims 80
   DEFAULT → the POOL reveals the fulfillment, FINISHES the escrow → claims 80
```

| Step | XRPL primitive | `services.py` |
| ---- | -------------- | ------------- |
| Tokenize receivable into N shares | `MPTokenIssuanceCreate` (`TF_MPT_CAN_ESCROW`) + mint | `create_invoice_token` |
| Pledge a fraction as collateral | `EscrowCreate` with an `MPTAmount` + condition | `escrow_mpt` |
| Default → pool claims | `EscrowFinish` (reveal fulfillment) | `finish_mpt_escrow` |
| Repay → exporter reclaims | `EscrowCancel` (after `cancel_after`) | `cancel_mpt_escrow` |

The PREIMAGE-SHA-256 `(condition, fulfillment)` pair is generated in
`make_condition()` (hand-rolled DER, no extra dependency). The **fulfillment is the
secret** that unlocks the collateral; the backend holds it off-ledger
(`Invoice.escrow_fulfillment`, never serialized) and only reveals it on a real
default. `cancel_after` must sit comfortably ahead of the ledger close time — a
window under ~30s is rejected with `tecNO_PERMISSION`; 60s is the safe floor, and
in production it is the invoice maturity.

**Endpoints** (on the existing invoice viewset): `POST /api/invoices/<id>/tokenize/`
(tokenize + pledge), `POST /api/invoices/<id>/collateral/claim/` (default path),
`POST /api/invoices/<id>/collateral/release/` (repay path). Settlement also
attempts the release automatically. All of this was proven end-to-end on Devnet
(`python manage.py demo_collateral`): both the repay→release and default→claim
paths returned `tesSUCCESS`, with the exporter's retained shares and the pool's
claimed shares reading correctly off the ledger at each step.

## 6. The knobs Zetlar controls

All on `StructuredPool` ([`apps/fund/models.py`](../backend/apps/fund/models.py)),
priced into the structure and read by the engine:

| Knob | One line |
| ---- | -------- |
| `target_leverage` | Book / junior gearing; sets the XLS-66 `cover_rate_minimum` (5× ⇒ 25% min cover). |
| `senior_coupon_apr` | The capped, protected coupon the senior is paid (the junior's funding cost). |
| `gross_spread_apr` | The spread the whole book earns — the raw material the waterfall divides up. |
| `mgmt_fee_apr` | Zetlar's management fee, skimmed off the top. |
| `advance_rate` | Per-invoice advance (90% ⇒ 10% exporter holdback = per-name first loss). |
| `base_default_prob` | Expected per-name default rate over a cycle (from underwriting). |
| `recovery_rate` | Fraction of defaulted face recovered; LGD = advance_rate − recovery. |
| `correlation` | One-factor default correlation ρ — the silent killer the tail measures. |
| `max_buyer_concentration` | Cap on any one buyer's share of the book (diversification rule). |
| `cycle_days` | Invoice tenor (~60d); sets cycles/year and the per-cycle scaling. |
| `avg_invoice_face` | Average ticket; book / ticket = number of independent names (~50). |
| `stress_default_mult` | Deterministic "bad day" multiplier on default prob (8× seeded). |

## 7. The three honesty rules (baked into the engine)

These are the credibility of the whole thing. They come straight from
`simulation/` and are enforced in `engine.py`, not just documented.

1. **Positive-carry guard.** If `gross_spread_apr < senior_coupon_apr +
   mgmt_fee_apr`, leverage **destroys** value — you're borrowing senior money more
   expensively than the book earns, and gearing up just amplifies a loss. The
   engine sets `carry_positive = False` and the UI flags it. (Seeded: 18% > 10% +
   2%, so carry is positive — but the badge proves we check.)

2. **Size the junior to CVaR, not VaR.** We report the **tail** (mean of the worst
   5% of outcomes, **CVaR per cycle**), not the flattering 5th-percentile **VaR**.
   The simulation's cautionary finding: at one leverage point **VaR95 looked like
   +7.7%** (still positive — "looks fine!") while **CVaR95 was −40%** (the junior is
   actually getting wiped in the tail). VaR hides the cliff; CVaR shows it. The
   junior tranche is sized off CVaR.

3. **Diversification beats correlation.** Cap leverage around **4–6×** — *not* the
   ~14× the optimizer found "at the knee," which is only optimal if defaults are
   independent and never cluster. Enforce concentration caps. The engine's own
   Monte-Carlo demonstrates both halves:
   - **More names tighten the tail:** junior CVaR/cycle goes from ~**−33% at 10
     names** to ~**−5% at 250 names** (diversification working).
   - **Correlation undoes it:** raising ρ from **0 → 0.5** worsens junior CVaR from
     ~**−10% to ~−37%** and makes **senior impairment appear** at all. Clustering is
     what turns a diversified pool back into a tower.

   `monte_carlo_tail()` manufactures exactly this: a one-factor Gaussian copula
   (Vasicek / CreditMetrics) where a systemic factor `Z` sets the conditional
   default rate per cycle, so raising `correlation` literally moves probability mass
   into junior wipeout and senior impairment.

## 8. API surface

All under `/api/fund/` ([`apps/fund/views.py`](../backend/apps/fund/views.py),
[`urls.py`](../backend/apps/fund/urls.py)). Live capital is always read **back from
the ledger** (senior = vault assets; junior = JUNIOR MPT outstanding).

| Method | Path | Purpose |
| ------ | ---- | ------- |
| GET | `/api/fund/` | Full capital-stack state: tranches, leverage, live on-chain capital, projected senior/junior yields + the junior tail (VaR/CVaR/wipeout), waterfall, stress row, carry badge. |
| POST | `/api/fund/senior/deposit/` | Add senior capital `{name, amount}` — faucet a wallet, mint USD, deposit into the XLS-65 vault (receives share MPTs). |
| POST | `/api/fund/junior/deposit/` | Add junior first-loss capital `{name, amount}` — route USD into XLS-66 cover, then mint JUNIOR MPT (1 token = 1 USD). |
| POST | `/api/fund/engine/run/` | Originate a batch of real advances on-chain (`{advances}`, bounded 0–10) and project + persist the cycle's economics and tail. |
| GET | `/api/fund/runs/` | Engine-run history (on-chain advances + projected splits per batch). |

When no pool is seeded, `GET /api/fund/` returns `{ "seeded": false, … }` pointing
at `seed_demo --reset` so the UI degrades gracefully.

## 9. Demo script

1. **Stand it up.** `python manage.py seed_demo --reset` deploys the vault + broker
   + AMM, then the tranched pool on top: **400k senior** in the vault, **100k
   junior** posted as XLS-66 cover, a **5× leverage cap** on the broker, and the
   **JUNIOR MPT issued** (XLS-33, ticker `FLOATJ`) and minted to the junior LPs.
   The banner prints the senior/junior split, leverage, and the junior MPT id.
2. **Open the "Zetlar Yield" tab** alongside the existing "Get paid" exporter tab.
3. **Show the capital stack** — senior (protected, capped 10%), junior (first-loss,
   levered ~19%), exporter holdback (10% per invoice). Point at the 5× leverage and
   the live book (500k).
4. **Invest senior / back junior** — add a senior LP (USD → vault, gets share MPTs)
   and a junior LP (USD → cover, gets JUNIOR MPT). Both return real explorer links
   (vault deposit; cover deposit + MPT mint).
5. **Run the book.** Click "Run the book" (or `python manage.py run_engine
   --advances 2`): it originates **real XLS-66 advances** on Devnet (utilisation
   ticks up) and projects the cycle — the **senior 10% / junior ~19%** split, with
   the **junior CVaR tail** shown next to the headline.
6. **Point at the honesty.** The **positive-carry badge** (18% > 10% + 2%) and the
   **stress ("bad day") row** (defaults ×8) — does the junior get wiped, is the
   senior touched? That row, plus CVaR-not-VaR, is what makes it underwritable.

---

**See also:** [01 Architecture](01-architecture.md) (the off-chain/on-chain split
this respects), [04 Product](04-product.md) (the base invoice flow it wraps),
[09 Strategy](09-strategy-and-ideas.md) (the receivables direction), [10 Risk
Engine](10-risk-engine.md) (where `base_default_prob` / `advance_rate` come from),
and the Monte-Carlo it ports in `simulation/`.
