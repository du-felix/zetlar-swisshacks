# 10 · Risk & Underwriting Engine

How the platform decides **whether to finance an invoice, how much to advance,
and at what price** — and where real data feeds plug in.

> Code lives in `backend/apps/risk/`. Frontend panel: `frontend/src/components/RiskPanel.tsx`.

## Why it exists

Receivables financing is only as good as its underwriting. The engine turns each
invoice into three decisions:

1. **Approve / Review / Decline** — is it financeable at all?
2. **Advance rate** — what fraction of face value we front (the risk-priced rate
   that *replaces* the old hardcoded `0.98`).
3. **Price** — implied discount/APR, derived from the advance rate.

It is a **transparent weighted scorecard**, not a black box: every number on the
dashboard traces back to one input. That is what an underwriter — and a judge —
wants to see.

## The model

Three **hard gates** can veto any deal outright; six **weighted factors**
produce a 0–100 score for everything that clears them.

### Hard gates (any fail → DECLINE)

| Gate | Question | Source |
| ---- | -------- | ------ |
| `cfdi_valid` | Invoice exists & uncancelled in SAT/CFDI? | CFDI/SAT |
| `not_double_financed` | Not already pledged to another factor? | internal ledger / CFDI |
| `sanctions_clear` | Both parties clear OFAC/EU/UN? | sanctions screening |

### Scored factors

| Factor | Weight | What it measures | Main source |
| ------ | -----: | ---------------- | ----------- |
| Buyer credit | 30% | Will the **US buyer** pay? (dominant in non-recourse) | credit bureau + CFDI payment history |
| Seller fraud & delivery | 20% | Is the invoice real; will goods be delivered? (dilution) | CFDI history |
| Country / macro / FX | 15% | Sector, tariff and peso-volatility risk | macro / trade-policy feeds |
| **On-chain track record** | **15%** | Has this exporter **financed, repaid — or defaulted — with us before?** | **encrypted credit history on XRPL** |
| Invoice validity | 12% | Confirmed by buyer; sane terms | CFDI + buyer confirmation |
| Concentration | 8% | Over-exposure to one buyer/seller | internal portfolio |

Score → decision: **≥70 APPROVE**, **55–70 REVIEW**, **<55 DECLINE**. The advance
rate is interpolated across the financeable band (≈0.92 → 0.975). Weights and
thresholds are constants at the top of [`scoring.py`](../backend/apps/risk/scoring.py)
— tune them in one place.

## Data sources — real vs. stub

The scorecard (`scoring.py`) is **pure and final**. What is *stubbed* is the data
that feeds it. Each connector in
[`connectors.py`](../backend/apps/risk/connectors.py) returns deterministic mock
signals today and is a drop-in seam for the real API tomorrow. The assessment
records, per feed, whether the data was `stub` or `live` (`data_sources`), and
the UI shows a **“Demo data”** badge while any feed is stubbed.

| Feed | Status today | Real integration | Fills |
| ---- | ------------ | ---------------- | ----- |
| **CFDI / SAT — validity** | **LIVE** ✅ | SAT's public `ConsultaCFDIService` (`sat_cfdi.py`) — no auth. Given UUID + issuer/receiver RFC + total it returns **Vigente / Cancelado** and the **EFOS** fraud-list check. Drives the `cfdi_valid` hard gate + `invoice_authenticity`. | validity, cancellation, EFOS |
| **CFDI / SAT — history** | mock | the issuer's **authenticated** records via a PAC (*Proveedor Autorizado de Certificación*) + the **Complemento de Pago** for real payment dates. (Payment status is *not* in the public endpoint.) | dilution, tenure, concentration, confirmation |
| **Buyer credit** | mock | Dun & Bradstreet (PAYDEX), Experian Business or Creditsafe, keyed on legal name / DUNS | `buyer_credit_score`, `buyer_days_beyond_terms` |
| **Macro / FX** | deterministic mock | sector indices, an HS-code tariff-exposure model, a peso-volatility feed | `sector_risk`, `tariff_exposure`, `fx_volatility` |
| **Sanctions** | clears everyone | a real OFAC/EU/UN screening provider | `sanctions_clear` |
| **On-chain track record** | **LIVE** ✅ | the exporter's OWN history with us, **read straight off the XRP Ledger** — no third party needed | `platform_prior_deals`, `platform_prior_repaid`, `platform_prior_defaults`, `platform_defaulted_amount` |

### On-chain credit memory — the "why chain?" for underwriting

Every advance, repayment and **default** we book for an exporter is anchored to
the XRP Ledger, attached to that exporter's account, as an **encrypted attestation
signed by the platform** (`apps/xrpl_gateway/services.py` → `record_credit_event`,
`crypto.py`). The result is a permanent, tamper-evident credit registry that:

- **no single lender's private database can provide** — it is a neutral *shared*
  ledger, so it also kills double-pledging across financiers;
- is **publicly verifiable** (anyone sees an event exists and can check its
  integrity hash) yet **private in content** (only Float holds the key);
- the engine **reads back on every assessment** (live ledger state, never cached),
  so a borrower who has repaid is priced better and one who has **defaulted before
  is priced worse** — with the evidence on-chain, not our word against theirs.

The same primitive anchors the **invoice** (`attest_invoice`) and the **financing
contract**, which the US buyer **accepts on-chain** via the XLS-70 Credential
handshake (`issue_contract` → `accept_contract`). Verify the whole path on Devnet
with `python manage.py credit_smoketest`. Read an exporter's decrypted history at
`GET /api/risk/exporters/<address>/history/`; mark a demo default with
`POST /api/invoices/<id>/default/`.

> **CFDI is the moat.** Mexico's mandatory e-invoicing gives verifiable invoice
> authenticity, real payment history and concentration that most corridors can't
> offer. It feeds four of the six dimensions. See the strategy notes for why this
> matters.

### The “Verify on SAT” / “Refresh credit” buttons

- **Verify on SAT** takes a real invoice's **UUID + issuer/receiver RFC**, saves
  them on the invoice, and validates the receivable against SAT's public service
  for real. A genuine invoice returns **Vigente**; a cancelled one **fails the
  `cfdi_valid` gate** → DECLINE. The panel then shows a green **“SAT: Vigente”**
  badge instead of **“Demo data.”**
- **Refresh credit** re-pulls the (still-stubbed) credit bureau and rescores.

When the remaining connectors go live, the buttons keep working unchanged — only
the connector body and the recorded source (`stub` → `live`) change.

## API

Mounted at `/api/risk/`:

| Method | Path | Purpose |
| ------ | ---- | ------- |
| GET | `/risk/assessments/` | List all assessments (underwriter overview) |
| GET | `/risk/invoices/<id>/` | Get-or-compute an invoice's assessment (read-through; never mutates the invoice) |
| POST | `/risk/invoices/<id>/assess/` | (Re)score; pushes the risk-priced advance rate onto a DRAFT invoice. Optional body `{ "overrides": { ... } }` for analyst inputs |
| POST | `/risk/invoices/<id>/import-cfdi/` | Validate against SAT (optional body `{cfdi_uuid, issuer_rfc, receiver_rfc}`), then rescore |
| POST | `/risk/invoices/<id>/refresh-credit/` | Re-pull the credit bureau, then rescore |

## How it connects to financing

The existing on-chain `finance` action reads `Invoice.advance_rate`. The engine
**writes the risk-priced rate onto that field** (on `assess`, DRAFT invoices
only), so settlement automatically uses the underwritten rate — no change to the
XRPL gateway. The dashboard assesses every draft on load, shows the scorecard,
and **disables financing when the decision is DECLINE**.

## Run it

```bash
cd backend && source .venv/bin/activate
python manage.py migrate
python manage.py seed_risk_demo   # scores all invoices + adds a REVIEW and a DECLINE case
python manage.py test apps.risk   # 9 scorecard unit tests
```

## Extending

- **Add a factor:** add a field to `RiskInputs`, a `_score_*` function, and a
  weight (keep weights summing to 1.0). Tests in `tests.py` guard the invariants.
- **Go live on a feed:** replace the body of the matching `connectors.py`
  function with the real call; return the same field names. Nothing else changes.
- **Credit decisioning:** the advance-rate / PD curves are constants in
  `scoring.py` — calibrate against realised defaults once you have them.
