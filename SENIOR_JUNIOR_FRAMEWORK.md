# The Senior / Junior Framework — Zetlar Yield, end to end

*How the tranched "ladder" turns one book of invoices into two very different
investments. Numbers are the seeded config in `backend/apps/fund/` (PR #59).*

---

## The core idea: two kinds of money funding one book

You have one pool of invoices — ~50 short-dated (~60-day), over-collateralised
US-buyer receivables, each paying a spread. Instead of funding that book with one
undifferentiated pot of money, the funding is split into **two tranches** stacked in
a ladder. Same assets underneath; two different claims on top.

- **Senior** = *debt*. Protected, capped return, paid first.
- **Junior** = *equity*. First-loss, levered, uncapped return, paid last.

The senior **lends to** the structure; the junior **owns** the structure. The junior
pays the senior a fixed coupon for the use of its money and keeps whatever is left.

---

## The senior tranche (protected)

| | |
| --- | --- |
| **Who** | Banks, treasuries, stablecoin funds — want a bond-like return |
| **Capital (seeded)** | **$400,000** |
| **Return** | a **capped coupon, ~10% APR** — all they get, even if the book booms |
| **Loss position** | **last** — only after the holdbacks *and* the entire junior are gone |
| **On-chain form** | deposit into the **XLS-65 vault**, hold the **vault-share MPT** |

Think senior noteholder in an ABS deal: low risk, fixed coupon, sleeps at night.

---

## The junior tranche (equity / first-loss)

| | |
| --- | --- |
| **Who** | Zetlar GP + risk-seeking on-chain LPs |
| **Capital (seeded)** | **$100,000** |
| **Return** | the **entire leftover spread of the whole book, uncapped** — **~19% APR** seeded |
| **Loss position** | **second** (first across the pool) — *paid to absorb the tail*; downside capped at −100% of their own equity |
| **On-chain form** | their USD **becomes the XLS-66 broker "cover"** (the first-loss buffer); they hold a **JUNIOR MPT (XLS-33)** as their claim (1 token = 1 USD) |

Below both tranches is a third, per-invoice rung: the **exporter holdback**. Each
invoice is advanced at only **90%**, so the exporter's un-advanced **10%** takes the
*first* hit on *that specific invoice* before any pool capital is touched.

---

## How they combine: the leverage identity

```
leverage = (senior + junior) / junior = (400k + 100k) / 100k = 5×
```

$100k of junior equity controls a **$500,000 book**. The junior earns the spread on
all $500k but only put up $100k — that is the leverage. Crucially it comes from the
**capital structure** (senior debt funding junior equity over a diversified pool),
*not* from re-pledging the same asset down a chain. Same gearing as a
re-hypothecation tower, but the risk is **diversified across ~50 names** instead of
**cascaded down a chain** — one default is ~2% of the book, absorbed by the junior,
no domino.

The cap is enforced **by the ledger, not by Python**: 5× ⇒ junior ≥ 25% of senior ⇒
`cover_rate_minimum = 25%` on the XLS-66 broker. The protocol then *rejects* any loan
that would push debt past 4× the posted cover. **The cap is the amendment.**

---

## The waterfall: who gets paid, who eats losses

Two opposite orderings — **income flows down, losses climb up.**

**Income (each ~60-day cycle):**
```
gross spread on the whole book
  − management fee            → Zetlar
  − senior coupon (CAPPED)    → senior
  − credit losses
  = junior residual (UNCAPPED) → junior keeps everything left
```

**Losses (bottom-up):**
```
exporter holdback (per invoice) → junior equity (pool) → senior coupon → senior principal
```

The senior is a fixed slice off the top; the junior is the shock absorber **and** the
residual claimant. That asymmetry is the entire design.

---

## Worked numbers (the seeded 5× book)

| One 60-day cycle | USD | How |
| --- | --: | --- |
| Gross spread income | **15,000.00** | 500,000 × 18% × 60/360 |
| − Management fee | −1,666.67 | 500,000 × 2% × 60/360 |
| − Senior coupon (capped) | −6,666.67 | 400,000 × 10% × 60/360 |
| − Expected credit loss | −3,500.00 | 500,000 × 1% × LGD 0.70 |
| **= Junior residual** | **3,166.66** | the remainder |

- **Junior:** 3,166.66 / 100,000 = **3.17% per cycle** → ×6 ≈ **19% APR** (≈ **20.6% APY**
  compounded, because the short tenor recycles capital ~6×/year).
- **Senior:** **10% APR**, flat.
- **LGD** (loss given default) = advance_rate − recovery = 0.90 − 0.20 = **0.70** per $1
  of defaulted face.

---

## Why each side takes the deal

**Senior (the bank).** Diversified (50 independent names, not one chain),
over-collateralised (10% holdback per name), short duration (~60 days, low rate
risk), and the **junior's $100k thickness is their attachment point** — defaults must
blow through ~20% of gross exposure before the senior is even touched. Underwritable.

**Junior (the degen).** Earns the whole pool's spread on 5× their capital, minus the
coupon they pay the senior for the leverage. **Asymmetric** — capped −100% downside,
uncapped upside as spread or leverage rises. They are *paid* (the residual) precisely
*because* they stand in front of the senior.

---

## The honesty layer

Leverage on first-loss equity has a real tail, and the engine reports it instead of
hiding it. A one-factor Gaussian (Vasicek) copula Monte-Carlo gives **CVaR ≈ −11.8%
per cycle** (mean of the worst 5%), plus junior wipeout probability and senior
impairment probability (~0%). It reports **CVaR, not just VaR**, and shows the wipeout
odds rather than asserting safety. A **positive-carry guard** flags
`carry_positive = False` if gross spread (18%) ever fails to clear senior coupon
(10%) + fee (2%) — because then leverage would *destroy* value.

---

## One-line mental model

> Senior debt funds junior equity; the combined money buys a diversified book; the
> book's spread is split down a waterfall (senior a fixed cut, junior the rest); the
> junior is levered and first-loss, the senior protected and capped — **same gearing
> as a tower, opposite tail.**

*Deeper mechanics (XLS-65/66/33 mapping, the engine math, recycling/compounding) are
in [`LADDER_PROTOCOL_EXPLAINED.md`](LADDER_PROTOCOL_EXPLAINED.md).*
