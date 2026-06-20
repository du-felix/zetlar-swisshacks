# Buyer-Anchored Decisioning Model

Credit-risk decisioning for **small-ticket, thin-file** Mexican-exporter invoices
owed by **US buyers**. Not a black box — every factor, weight, and number is in
[`weights.py`](weights.py), and every output traces to an input via `reasons` and
`breakdown`.

```python
from apps.risk.decisioning import assess_invoice, Buyer, Exporter, Context, InvoiceForAssessment

result = assess_invoice(invoice, buyer, exporter, context)
# → AssessmentResult(decision, advance_rate, limit, expected_loss,
#                    priced_spread, requires_insurance, reasons[], score, breakdown)
```

## The thesis: underwrite the BUYER, de-risk STRUCTURALLY

A new Mexican exporter has no credit file. Underwriting *them* would decline every
deal. So we don't. We underwrite the **US buyer who actually pays**, and we make
thin-file safe with three structural levers, not by "being smarter":

1. **Verification hard gates** — SAT-Vigente, EFOS-clean, RUG-unpledged (consumed
   from `apps.verification`). Any fail → instant DECLINE. The paper must be real,
   live, and unpledged before credit even matters.
2. **Buyer confirmation gate** — an *unconfirmed* invoice can never auto-APPROVE;
   it caps at REVIEW. We only advance freely against buyer-acknowledged
   (reverse-factoring) receivables — that is what neutralises exporter risk.
3. **Trade-credit insurance** — wrapping US-buyer default risk (Allianz Trade /
   Coface / Atradius) collapses LGD by the coverage fraction, which is what makes
   these tickets *fundable* (see economics below).

## Decisioning flow

```
assess_invoice(invoice, buyer, exporter, context)
│
├─ HARD GATES (from verification): SAT-Vigente · EFOS-clean · RUG-unpledged
│     any fail → DECLINE
│
├─ SCORE (0–100) = 0.70·buyer + 0.18·invoice_behaviour + 0.12·exporter
│     • buyer      : creditworthiness (65%) + payment history/DBT (35%); no financials → capped
│     • invoice    : 100 − fraud penalties (round-tripping, cancellation rate, anomalies, new relationship)
│     • exporter   : tenure + frequency + CFDI depth, FLOORED at 45 (can't sink a confirmed deal)
│
├─ DECISION: ≥70 → APPROVE (needs buyer-confirmed) · 55–70 → REVIEW · <55 → DECLINE
│
└─ PRICE THE DE-RISKING:
      • advance_rate   = f(buyer score) + insurance bonus, capped 0.95
      • limit          = f(buyer) × exporter capacity × concentration headroom
      • expected_loss  = PD(buyer) × LGD × EAD ; insurance multiplies LGD by (1−coverage)
      • priced_spread  = annualised net (fee − funding − insurance − EL) on deployed capital
      • requires_insurance = uninsured EL rate > 1.0%  (i.e. anything short of a top buyer)
```

## Why buyer-anchoring makes thin-file safe

The exporter layer is only **12%** of the score *and* floored at 45/100, so a
brand-new exporter with zero history still clears if the buyer is strong and has
confirmed the invoice. The thin file sizes the *limit* (how much we extend), never
the *decision* (whether we fund). Risk sits with the obligor we can actually
assess — and then we insure even that.

## How insurance turns these into DFI-fundable assets

`economics.py` makes it concrete. **$15k ticket, 60-day term, 3% fee, 10% cost of
capital, 3% buyer PD:**

| | advance | fee | funding | insurance | expected loss | **net** | annualised |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Uninsured** | $12,750 | $450 | $210 | $0 | $210 | **$30** | 1.4% |
| **Insured**   | $13,500 | $450 | $222 | $13 | $22 | **$192** | 8.7% |

Cover costs ~$13 but removes ~$188 of expected loss and unlocks a higher advance —
turning a barely-viable 1.4% asset into a clean 8.7% one with a predictable,
insured loss profile a development-finance institution can fund. That is the
unit-economics case for small-ticket factoring.

## Concentration limits + reserve

Per-buyer (≤20%), per-exporter (≤15%), per-sector (≤30%) caps throttle the limit
to remaining headroom (a breach → limit 0, REVIEW not APPROVE). The portfolio
reserve scales with the most-concentrated obligor dimension.

## Post-advance recourse

If SAT flips an invoice to Cancelado after funding, the re-poll worker
(`apps.verification.repoll`) marks the financing cancelled and a re-assessment
fails the SAT hard gate → DECLINE → recourse against the exporter.

## Run it

```bash
python manage.py assess_scenarios          # 5 archetypes + insurance economics
python manage.py test apps.risk.tests_decisioning   # 11 unit tests
```

Archetypes: (a) thin exporter + strong confirmed buyer + insured → APPROVE high
advance · (b) strong exporter + unconfirmed → REVIEW/hold · (c) RUG double-pledge
→ DECLINE · (d) buyer concentration breach → limit throttled · (e) post-advance
cancellation → recourse.

> All numbers are **illustrative** and encode a thesis, not a calibration on real
> loss data. Every assumption lives in `weights.py`; tune there.
