# Zetlar — every metric, and how to check it

Every number in the pitch deck is either (a) an external statistic with a public
source, or (b) computed by the Monte-Carlo engine in this folder. This file lists
all of them. Nothing here is hand-waved — you can reproduce the model numbers in
~1 second.

## Reproduce it yourself

```bash
cd simulation
python validate.py             # 26/26 engine identities + a 300k-path benchmark (~0.06s)
python verify_deck_metrics.py  # reproduces every headline deck number under the IDEAL params
```

`verify_deck_metrics.py` prints each metric as `claim vs computed vs PASS/FAIL`.
`validate.py` proves the engine obeys the 26 cash-flow / probability identities it
was built around. Both exit non-zero on any failure.

## The IDEAL parameters (the deck's operating point)

Defined as `scenarios.IDEAL` (= `REALISTIC` financed with a ~10%/yr senior coupon).
Tenor is one ~90-day factoring cycle; rates are **per cycle**.

| Parameter | Value | Why this value |
| --------- | ----- | -------------- |
| `spread_base` | **5%/cycle** gross | Pricing power on SMBs with no bank alternative. Thin-file factoring/early-pay discounts run ~4.5–9%/cycle; 5% is the conservative end. |
| `default_prob` | **0.6%/cycle** | Risk sits on the **US buyer** (creditworthy importer), not the Mexican SME; invoices are CFDI-verified against SAT. |
| `recovery_rate` | **75%** | Trade-credit insurance covers most of a defaulted receivable. |
| `correlation` | **0.12** | Honest single-corridor systemic correlation (one FX / tariff regime). **Not** zeroed — the tail is priced, not hidden. |
| `interest_rate` | **2.41%/cycle** | Senior coupon: (1.0241⁴ − 1) ≈ **10%/yr** paid to senior LPs. |
| `advance_rate` | **97%** | Advance 97% of face to the exporter. |
| `ltv` | **0.83** | → **~4× leverage**, a disciplined operating point below the ruin cliff. |

The senior coupon is a *dial*: raising it lifts the senior yield but is paid out of
the equity. At 10%/yr senior the equity still clears ~40%/yr (below).

## Model metrics (computed — see `verify_deck_metrics.py`)

| Deck claim | Where | Computed (IDEAL, 300k paths) |
| ---------- | ----- | ---------------------------- |
| Senior coupon ~10%/yr | slides 5/6/8 | 10.0%/yr |
| Leverage ~4× → equity 25% / senior 75% | slide 6 | 4.00× → 25% / 75% |
| Equity ROE ~40%/yr | slide 8 | 16.3%/cycle → **57%/yr** (×3 redeploy) / 83% (×4). 40% is the conservative end. |
| Gross asset ~20%/yr | slide 2 | 5%/cyc × 4 = 20% |
| Ruin at operating point <0.5% | slides 8/19 | 0.00% |
| Stress crash: equity worst-5% ~−6%, wipeout <0.1%, senior untouched | slide 8 | CVaR95 −6.6%, ruin 0.01% (insurer→40% recovery, ρ→0.25) |
| Correlation multiplies ruin ~10× | slide 9, A4 | base ~4× regime: ρ=0 → 0.03%, ρ=0.5 → 0.34% (×10) |
| Uninsured tail: VaR95 +7.7%, CVaR95 ~−40% | A2 | +7.7% / −40.4% (raw base case, 20% recovery) |
| 300k paths · 26/26 invariants · 0.06s | A1 | `validate.py`: 26/26 PASS, 0.06s for 300k×8 |

**Two regimes, on purpose.** Headline returns/risk use **IDEAL** (the insured,
calibrated operating point). The *illustrative* appendix charts — the leverage
cliff (A3), correlation killer (A4), uninsured tail (A2), danger map (A6) — use the
**base** preset so the dynamics are visible (at IDEAL, ruin is ~0 everywhere, which
is the point: discipline keeps us off the cliff). Both presets are in
`leverage_sim/scenarios.py`; `verify_deck_metrics.py` reproduces numbers from each.

## External statistics (public sources)

| Deck claim | Verdict | Figure & source |
| ---------- | ------- | --------------- |
| US–Mexico two-way goods trade ~$872B (2025) | ✅ accurate | $871.6B (2025); $837.6B (2024). US Census Bureau, *Trade in Goods with Mexico* (c2010). |
| Mexico = #1 US trading partner since 2023 | ✅ accurate | #1 in 2023, 2024, 2025 (overtook China in 2023). US Census Bureau / USTR. |
| ~$44B/month flows north | ✅ accurate (2025) | US imports from Mexico $534.3B (2025) = $44.5B/mo; $41.9B/mo in 2024. US Census Bureau. *(Deck previously said $45B — corrected to $44B.)* |
| ~5% of Mexican firms use bank credit | ✅ accurate | 10.8% of economic units obtained any financing × 44.4% from banks ≈ **4.8%**. INEGI, *Censos Económicos 2024* (2023 data). |
| Ripple + Bitso brought RLUSD + MXNB to XRPL (~Jun 11 2026) | ✅ accurate | RLUSD live since Dec 2024; MXNB (Bitso/Juno) expanded to XRPL paired with RLUSD per Ripple/Bitso announcement, Jun 11 2026. |

Sources captured June 2026. The trade figures are full-year 2024 actuals + 2025
prints from the Census c2010 series; the INEGI figure is the 2024 Census
(definitive results, 2023 reference year).
