# Invoice Confirmation Gate — Design

**Date:** 2026-06-20
**Branch:** `feat/invoice-confirmation` (off `main`, which already carries the true-sale settlement)
**Status:** Approved design, pending implementation plan

## Problem

Any `DRAFT` invoice can be financed immediately. `financing.finance_invoice`
only checks `status == DRAFT` and that a `creditor_address` exists — it calls
none of the existing verification (`apps/verification`) or underwriting
(`apps/risk`) machinery. So anyone can create an invoice and draw an advance
against a receivable nobody has confirmed is real. This is the hole we close.

The fix is a **confirmation gate**: before an advance can be originated, the
named parties to the receivable must confirm it is genuine via a DocuSign-style
document. We require **two co-signers — the US buyer (debtor) and the buyer's
bank** — and we anchor the completed confirmation on-chain as an XLS-70
Credential so the trust gate lives on the same ledger as the money.

### What is NOT in scope (already done / deliberately excluded)

- **Settlement redirection** is already on `main` (true-sale factoring: buyer
  pays the factor, holdback rebated to the seller). The confirmation document's
  assignment clause is the contractual counterpart to that on-chain flow, but no
  settlement code changes here.
- No real email/SMS delivery — signing links are surfaced in the UI / returned
  by the API.
- No real signature cryptography — possession of the per-party token plus a
  recorded signer name constitutes the "signature" for the demo.
- No PDF/third-party e-signature integration — the document is generated
  text/HTML, hashed with SHA-256.

## Design principles

- **Counterparties see only fiat.** The buyer and bank portal shows invoice
  reference, parties, amount, currency, due date, and the assignment clause —
  no wallet, no token, no XRPL, never the word "ledger".
- **Postgres is authoritative; the credential is best-effort proof.** A Devnet
  failure must never block a confirmation that both parties signed. Mirrors the
  existing `tokenize_receivable` pattern in `financing.py`.
- **Isolated, well-bounded unit.** Confirmation is its own model + its own
  views, separate from `Invoice.status`. The gate is a single new precondition
  the financing path reads.
- **The agent inherits the gate for free** because it finances through the same
  `finance_invoice` path.

## Components

### 1. Data model — `apps/invoices/models.py`

New model `InvoiceConfirmation` (one-to-one with `Invoice`). `Invoice.status`
is left untouched; the gate reads this model.

| Field | Type | Notes |
| ----- | ---- | ----- |
| `invoice` | OneToOneField(Invoice, related_name="confirmation") | |
| `status` | CharField(choices) | `PENDING`, `PARTIALLY_SIGNED`, `CONFIRMED`, `DECLINED`, `EXPIRED` |
| `document_hash` | CharField | SHA-256 (hex) of the generated document |
| `buyer_token` | CharField(unique, indexed) | opaque URL-safe token |
| `buyer_signer_name` | CharField(blank) | who signed |
| `buyer_signed_at` | DateTimeField(null) | |
| `bank_token` | CharField(unique, indexed) | opaque URL-safe token |
| `bank_signer_name` | CharField(blank) | |
| `bank_signed_at` | DateTimeField(null) | |
| `credential_type` | CharField | `INVOICE_CONFIRMED_<reference>` |
| `credential_tx_hash` | CharField(blank) | best-effort on-chain anchor |
| `credential_accepted` | BooleanField(default=False) | subject accepted on-ledger |
| `created_at` / `updated_at` | DateTimeField | |

`status` transitions:
`PENDING` → (one signs) `PARTIALLY_SIGNED` → (both signed) `CONFIRMED`.
A signer may `DECLINE` → `DECLINED`. (`EXPIRED` reserved; no timer in v1.)

### 2. The confirmation document

Generated from invoice fields: reference, buyer name, seller name, amount,
currency, due date, plus the **assignment clause** ("you, the buyer, confirm
this is a genuine payable you owe, and you will pay Float directly at maturity,
not the seller"). Rendered as text/HTML; `document_hash = sha256(canonical text)`
is stored at envelope creation so any later mutation is detectable.

### 3. Endpoints

Operator/exporter-facing (under `/api/invoices/`):
- `POST /api/invoices/<id>/confirmation/` — open the envelope. Creates the
  `InvoiceConfirmation` (status `PENDING`, two tokens, document hash). Returns
  the two signing links. Idempotent: returns the existing envelope if one is
  already open.
- `GET  /api/invoices/<id>/confirmation/` — operator view of confirmation status
  (who signed, when, on-chain anchor ref).

Counterparty-facing, token-gated, **fiat-only** (under `/api/confirm/`):
- `GET  /api/confirm/<token>/` — returns the document to review plus which role
  the token is (buyer or bank) and current signed state. No auth beyond the
  token. Contains zero blockchain fields.
- `POST /api/confirm/<token>/sign/` — body `{signer_name, decision: "sign"|"decline"}`.
  Records the signature/timestamp. If this is the second signature →
  transition to `CONFIRMED` and trigger the on-chain anchor (best-effort).

### 4. On-chain anchor (best-effort, DB-authoritative)

When the confirmation reaches `CONFIRMED`:
- A new custodial **`bank` wallet** (seeded in `seed_demo`) is the credential
  **issuer** (the buyer's bank attests).
- `services.issue_credential(bank.seed, exporter.address, credential_type)` with
  `credential_type = INVOICE_CONFIRMED_<reference>` (per-invoice, so an
  account-scoped credential maps to one receivable).
- `services.accept_credential(exporter.seed, bank.address, credential_type)`
  (we control both custodial wallets, so acceptance is automatic).
- Store `credential_tx_hash`, set `credential_accepted=True` on success.
- Any exception is swallowed (logged): the confirmation stays `CONFIRMED`.

Lives in a new helper (e.g. `apps/invoices/confirmation.py`) so the view stays
thin and the agent/operator share one path. Reuses the existing XLS-70 helpers
in `apps/xrpl_gateway/services.py` (`issue_credential`, `accept_credential`,
`has_credential`).

### 5. The gate — `financing.finance_invoice`

New precondition near the top, after the `DRAFT`/`creditor_address` checks:

```python
conf = getattr(invoice, "confirmation", None)
if not conf or conf.status != InvoiceConfirmation.Status.CONFIRMED:
    raise FinancingError("Invoice is not buyer/bank-confirmed — cannot finance.")
# best-effort on-chain check: warn (don't block) if the ledger disagrees
```

The on-chain `has_credential(...)` check is logged-only when the DB says
`CONFIRMED` but the ledger has no accepted credential (Devnet flake tolerance).
The autonomous agent (`apps/agent/engine.py`) gets this gate for free.

### 6. Frontend

- **Counterparty portal** — standalone route `/confirm/:token` in the React app.
  Plain fiat document (parties, amount, due date, assignment clause) + "Review &
  Sign" with a name field. No wallet/XRPL/token UI of any kind. Calls
  `GET/POST /api/confirm/<token>/` via `lib/api.ts`.
- **Operator/exporter** — on the invoice detail/card: a "Request confirmation"
  button that opens the envelope and shows the two signing links + per-party
  signed status. The **Finance button is disabled until `CONFIRMED`**, with a
  tooltip explaining why.

### 7. Seeding / demo

- Add a `bank` wallet to `seed_demo` (faucet-funded, paced like the others).
- Optional `seed_confirmation_demo` management command that opens an envelope and
  co-signs it, so the demo can show a fully confirmed invoice without manual
  clicking. Signing links are shown in the UI (no email).

## Data flow (happy path)

```
exporter creates invoice (DRAFT)
        │
operator: POST /invoices/<id>/confirmation/  → InvoiceConfirmation(PENDING) + 2 links
        │
buyer opens /confirm/<buyer_token>/  → reviews fiat doc → POST sign  → PARTIALLY_SIGNED
bank  opens /confirm/<bank_token>/   → reviews fiat doc → POST sign  → CONFIRMED
        │                                                                │
        │                                            best-effort: bank wallet issues
        │                                            XLS-70 credential, exporter accepts
        │                                            (credential_tx_hash stored)
        │
operator: POST /invoices/<id>/finance/  → gate passes (CONFIRMED) → XLS-66 loan originated
```

## Testing

- **Model/transitions**: PENDING → PARTIALLY_SIGNED → CONFIRMED; decline path;
  idempotent envelope creation.
- **Gate**: `finance_invoice` raises `FinancingError` when no/unconfirmed
  confirmation; succeeds when `CONFIRMED`. Agent path covered by the same gate.
- **On-chain anchor**: best-effort — confirmation still `CONFIRMED` when the
  credential call raises (mock `services.issue_credential` to throw).
- **Endpoints**: token-gated `GET/POST /confirm/<token>/`; wrong/unknown token
  rejected; second signature flips to CONFIRMED; counterparty payloads contain
  no blockchain fields.

## Open questions resolved during brainstorming

- Trust anchor: **buyer + bank co-sign** (both required).
- Mechanism: **DocuSign-style document** sent to counterparties to sign.
- Anchoring: **on-chain XLS-70 Credential**, best-effort, DB-authoritative.
- Counterparty UX: **100% fiat**, no blockchain exposure.
- Reserve/settlement: **already handled on `main`** (true-sale, holdback rebate).
