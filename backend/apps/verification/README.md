# Invoice Verification & Anti-Double-Financing

The **gate** every receivable passes before any advance. It answers one question
with a structured, explainable decision (never a bare boolean):

> *Is this a real, live, unpledged, still-open receivable we may safely finance?*

```python
from apps.verification.verifier import verify_invoice, InvoiceInput
from apps.verification.adapters import CfdiRef, PaymentMethod

decision = verify_invoice(InvoiceInput(
    cfdi=CfdiRef(issuer_rfc="EKU9003173C9", recipient_rfc="XAXX010101000",
                 total="100000.00", uuid="…", seal_last8="aB3dE9Zq"),
    amount=Decimal("100000.00"),
    declared_payment_method=PaymentMethod.PPD,
))
# → VerificationDecision(approved=bool, reasons=[...], signals={...})
```

**Language: Python.** This service lives in the Django backend, reuses the *real*
SAT SOAP client already in the repo (`apps/risk/sat_cfdi.py`), needs a DB-enforced
uniqueness constraint for the anti-double-financing ledger, and is consumed
in-process by the risk model (`apps/risk`) — so a separate runtime/language would
only add a serialization boundary.

## Verification flow (sequence)

```
verify_invoice(invoice)
│
├─ 1. REAL & LIVE  ── SatAdapter.consulta(cfdi) ─────────────► SAT ConsultaCFDIService
│      reject if: Estado=Cancelado / No Encontrado,            (real, public, no auth)
│                 EstatusCancelacion="En proceso",
│                 issuer EFOS-flagged (art. 69-B),
│                 or SAT unreachable (FAIL CLOSED)
│
├─ 2. UNPLEDGED  ── RegistryAdapter.find_active(uuid) ───────► our Postgres ledger (fast path)
│                ── RugAdapter.check(issuer_rfc, uuid) ──────► RUG (Registro Único de Garantías)
│      reject if: an active internal financing exists,
│                 or RUG shows a prior security interest
│
└─ 3. OPEN  ── PaymentAdapter.payment_state(cfdi) ───────────► Complemento de Pago feed
       reject if: PUE (paid in one exhibition, not deferred),
                  or a Complemento de Pago already settled it
       approve if: PPD + no complemento yet  →  open receivable
```

Committing a financing is a **separate, idempotent** step so verification can be
re-run with zero side effects:

```python
created, record, msg = register_financing(invoice, lender="OurFund")
```

Post-advance lifecycle (run on a schedule over active financings):

```python
from apps.verification.repoll import repoll_invoice, check_settlement
repoll_invoice(invoice.cfdi)     # SAT flipped to Cancelado → recourse_required=True, record → cancelled
check_settlement(invoice.cfdi)   # Complemento de Pago found → record → repaid (captures pay date/amount/balance)
```

## What's REAL vs STUBBED

| Concern | Adapter | Status | Notes |
| ------- | ------- | ------ | ----- |
| SAT CFDI status | `LiveSatAdapter` | **REAL** | Wraps `apps/risk/sat_cfdi.py`; public SOAP, no creds. `StubSatAdapter` for offline/CI. |
| RUG lien search | `StubRugAdapter` | **STUB** | No stable public API; via certified-search provider / portal RPA. `LiveRugAdapter` raises until wired. |
| Complemento de Pago / PPD-PUE | `StubPaymentAdapter` | **STUB** | `MetodoPago` is read off the CFDI we hold; later complementos need the issuer's authenticated feed (PAC). |
| Internal registry | `DjangoRegistryAdapter` | **REAL** | Postgres-backed; the structural double-finance guard. `InMemoryRegistryAdapter` for tests. |

Default wiring uses stubs so dev/CI never touch the network. Flip SAT live with
`VERIFICATION_USE_LIVE_SAT=True`.

> **Note on SAT:** SAT stopped publishing the WSDL, but the SOAP service still
> runs at the documented endpoint, so we hand-build the envelope rather than
> generating a client from the WSDL.

## The structural anti-double-financing guarantee

`FinancedInvoice` carries a **partial unique index** — at most one *active*
(`pending|financed`) row per `invoice_uuid` (see `schema.sql`):

```sql
CREATE UNIQUE INDEX uniq_active_financing_per_invoice_uuid
    ON verification_financedinvoice (invoice_uuid)
    WHERE status IN ('pending','financed');
```

A second concurrent advance against the same CFDI fails with a unique-violation
that `register_financing` translates into a clean "already financed" no-op.
Double-financing is impossible *by construction*, not by checks we might forget.
Repaid/cancelled rows are excluded, so a UUID can be re-financed only after the
prior financing legitimately closes.

## Endpoints/fields to wire in production (all CONFIG — never hardcode)

| Setting | Purpose |
| ------- | ------- |
| `VERIFICATION_USE_LIVE_SAT` | Use the real SAT SOAP call (`ConsultaCFDIService.svc`). |
| `RUG_SEARCH_ENDPOINT` / `RUG_SEARCH_API_KEY` | RUG search provider — implement `LiveRugAdapter`. |
| `COMPLEMENTO_FEED_ENDPOINT` | Authenticated PAC/aggregator feed for Complemento de Pago + PPD/PUE. |

SAT query fields (the CFDI "expresión impresa"): `re` issuer RFC · `rr` recipient
RFC · `tt` total · `id` UUID · `fe` last 8 of the digital seal. Parsed back:
`Estado`, `EsCancelable`, `EstatusCancelacion`, `ValidacionEFOS`, `CodigoEstatus`.

Live SAT/RUG URLs and credentials are intentionally **not** committed.

## End-to-end pipeline (verify → assess → advance rate → XRPL)

`pipeline.underwrite_invoice(invoice)` is the single entry point the on-chain spine
calls. It runs the gate, then — only if it passes — the buyer-anchored credit model
(`apps.risk.decisioning`), persists both audit records (`VerificationRecord` +
`UnderwritingDecision`), and writes the priced `advance_rate` onto the invoice.
**Verification is the master gate:** a blocked invoice is DECLINE regardless of
buyer credit.

```
POST /api/underwrite/invoices/<id>/   run pipeline, persist, sync advance rate
GET  /api/underwrite/invoices/<id>/   latest persisted underwriting result
```

### Demo commands
```bash
python manage.py seed_underwriting_demo   # 5 beats: clean APPROVE + 4 gate blocks + recourse
python manage.py sat_smoketest --issuer … --recipient … --total … --uuid … [--seal …]
```
`sat_smoketest` calls the REAL public SAT service — point it at a real CFDI to show
a live "Vigente" in the demo.

## Tests

`python manage.py test apps.verification` — 24 tests: the gate matrix (cancelled,
in-process cancellation, EFOS, internal double-finance, RUG lien, clean approve,
PPD-open, complemento-settled, PUE), the DB-level structural guard, re-poll
recourse + complemento settlement, and the full pipeline (master-gate composition,
persistence, advance-rate sync, HTTP endpoints).
