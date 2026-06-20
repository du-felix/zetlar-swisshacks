# fiat-orchestration

The layer that turns **a normal bank transfer from a US buyer** into **instant
on-chain settlement (RLUSD/MXNB)** that funds a Mexican exporter — without zetlar
ever holding a banking licence, custodying fiat, or issuing IBANs.

A **licensed partner** (AMINA, or a BaaS/EMI such as BVNK / Bridge / Conduit)
issues the virtual IBAN, safeguards client funds, runs KYC/KYB, and operates the
stablecoin ramp. **We build everything around it**: allocation + mapping,
signed/idempotent webhooks, reconciliation, the on-chain bridge, an outbox so
side-effects fire exactly once, and a double-entry ledger that ties the fiat and
on-chain sides together for audit.

> This reads as *“we understood the regulated boundary and built right up to
> it”* — not *“we pretended to be a bank.”*

---

## Run it

```bash
cd backend
python -m fiat_orchestration            # end-to-end happy path (AMINA stub)
python -m fiat_orchestration baas       # same flow, BaaS stub (proves swap)
python -m fiat_orchestration.test_orchestration   # edge-case suite (no pytest needed)
python -m pytest fiat_orchestration/test_orchestration.py -q   # or via pytest
```

Zero external dependencies — stdlib only. State persists in an in-memory
`sqlite3` DB, so the schema's constraints are **really enforced** (the
anti-double-settlement guard is a DB `UNIQUE`, not a code comment).

---

## The flow (sequence)

```
US BUYER        PARTNER (licensed)         ORCHESTRATOR (this service)        ON-CHAIN / EXPORTER
   │                  │                              │                              │
   │                  │   1. allocate_viban() ───────┤  invoice approved for          │
   │                  │ ◀────────────────────────────┤  financing                     │
   │                  │   iban + account ref         │  store VirtualAccount (1:1),    │
   │                  │ ─────────────────────────────▶  PaymentIntent=AWAITING_FUNDS   │
   │                  │                              │                              │
   │ 2. wire/ACH ────▶│  funds land on vIBAN         │                              │
   │  (looks like a   │                              │                              │
   │   normal bank    │   3. signed webhook ─────────▶ verify HMAC sig               │
   │   transfer)      │   "funds received Y on X"    │ idempotency (UNIQUE event id)│
   │                  │                              │ reconcile vs expected         │
   │                  │                              │   match→RECONCILED            │
   │                  │                              │   under/over→EXCEPTION         │
   │                  │                              │ ledger: collection + fee      │
   │                  │                              │ enqueue SETTLE (outbox)       │
   │                  │                              │                              │
   │                  │   4. initiate_fx_conversion()│ ── drain outbox ──            │
   │                  │ ◀────────────────────────────┤  fiat → RLUSD                 │
   │                  │ ─────────────────────────────▶  record Settlement(leg) +    │
   │                  │   (peso) RLUSD → MXNB         │  repay vault on-chain ───────▶ XRPL tx
   │                  │                              │  ledger: FX legs              │
   │                  │                              │  intent=SETTLED → enqueue PAYOUT
   │                  │   5. payout() (SPEI / wire) ─▶                               │
   │                  │ ─────────────────────────────────────────────────────────────▶ exporter's
   │                  │                              │  ledger: payout               │  local account
   │                  │                              │  intent=PAID_OUT, vIBAN CLOSED│  ("money arrived")
```

State per invoice: `AWAITING_FUNDS → FUNDS_RECEIVED → RECONCILED → SETTLING →
SETTLED → PAYING_OUT → PAID_OUT` (or `→ EXCEPTION` for manual review).

---

## The regulated boundary

| Concern | **Licensed partner** (AMINA / BaaS) | **zetlar** (this service) |
| --- | --- | --- |
| Client-fund safeguarding / custody | ✅ holds the fiat | ❌ never touches fiat |
| Virtual IBAN issuance | ✅ issues the account number | ❌ requests + stores the mapping |
| KYC / KYB / sanctions | ✅ | ❌ (consumes partner's verdict) |
| Inbound payment + webhook | ✅ fires signed event | verifies sig, reconciles |
| Stablecoin ramp (fiat↔RLUSD↔MXNB) | ✅ executes the conversion | triggers + records tx refs |
| Payout into Mexico (SPEI) / USD wire | ✅ moves the money | instructs + books it |
| On-chain vault (RLUSD advance/repay) | — | ✅ via existing XRPL gateway |
| Reconciliation, idempotency, ledger | — | ✅ this is our product |

We hold **mappings + ledger**, nothing else. If we vanished, no client funds
would be stuck with us, because none ever are.

---

## Architecture

```
fiat_orchestration/
├── domain.py          typed entities + enums + STATE MACHINES (allowed transitions)
├── schema.sql         DDL; the constraints that make bad states impossible
├── db.py              sqlite repository + transaction() for the outbox pattern
├── config.py          provider config & secrets via env, with TODOs (no real creds)
├── providers/
│   ├── base.py        BankingProvider PROTOCOL + DTOs + HMAC sign/verify
│   ├── amina.py       AMINA-style licensed-bank stub   (every call marked TODO)
│   └── baas.py        BaaS-style EMI stub (BVNK/Bridge/Conduit pattern)
├── onchain.py         OnChainSettlementGateway protocol + stub (existing XRPL seam)
├── reconciliation.py  match incoming fiat vs expected (under/over/late/currency)
├── ledger.py          double-entry engine; every journal balances per currency
├── outbox.py          dispatch-once-with-retry for on-chain side effects
├── orchestrator.py    FiatOrchestrator — ties it all together (the core)
├── simulate.py        runnable end-to-end happy path
└── test_orchestration.py   edge cases (under/over/dup/late/sig/FX-retry/double-settle)
```

**Two seams the rest of the platform builds against**

- `providers/base.py::BankingProvider` — swap the partner by config; core logic
  never imports a concrete provider.
- `onchain.py::OnChainSettlementGateway` — the vault/RLUSD logic we already have
  in `backend/apps/xrpl_gateway/services.py`.

### Why these guarantees hold

- **No double allocation** — `virtual_accounts.invoice_id` is `UNIQUE` (1 vIBAN per invoice).
- **Idempotent webhooks** — `webhook_events(provider, provider_event_id)` is `UNIQUE`; a re-delivered event is a no-op.
- **No double settlement** — `settlements(payment_intent_id, leg)` is `UNIQUE`; a retry **updates** the row, it cannot insert a second on-chain leg. The outbox `dedupe_key` is the second guard; payouts also check the ledger before paying.
- **Exactly-once side effects** — outbox: mark dispatched (committed) → run handler (its own transaction) → mark done; failures retry up to `max_outbox_attempts`, then park for manual review.
- **Auditability** — append-only `audit_events` (every state transition) + double-entry `ledger_entries` (fiat and on-chain sides reconcile, per currency).

### Why Python (not TypeScript)

The on-chain settlement layer already exists in this repo as Python
(`xrpl_gateway/services.py`, `xrpl-py`). Building the orchestrator in Python lets
it call that seam directly and share the domain, rather than introducing a second
language + an RPC hop between fiat and chain on the critical settlement path.

---

## Wiring a real partner later

Everything external is a stub method with a `TODO(<PARTNER>)` and the expected
endpoint/payload shape. To go live with, e.g., AMINA:

1. **Credentials** — set `AMINA_API_BASE`, `AMINA_API_KEY`, `AMINA_WEBHOOK_SECRET`
   in the environment / secrets manager (see `config.py`). Nothing is committed.
2. **`providers/amina.py`** — replace the four stubbed calls with real HTTP:
   - `allocate_viban` → `POST {api_base}/v1/virtual-accounts`
   - `get_balance` → `GET {api_base}/v1/virtual-accounts/{ref}/balance`
   - `initiate_fx_conversion` → `POST {api_base}/v1/conversions`
   - `payout` → `POST {api_base}/v1/payouts`
   - `verify_and_parse_webhook` → confirm the real signature header + payload JSON
     shape; the HMAC-SHA256-over-raw-body verifier is already wired.
3. **`onchain.py`** — point `StubVaultGateway` at `apps.xrpl_gateway.services`
   (submit the RLUSD repay/advance tx, poll for `validated`, return the tx hash).
4. **Persistence** — swap the in-memory sqlite DSN for the real DB. The schema
   ports to Postgres by changing money `TEXT → NUMERIC(20,8)` and the autoincrement
   PK; constraints are standard SQL.
5. **Switching partners** is a one-line construction change (`AminaBankProvider`
   ↔ `BaasProvider`) — the orchestrator depends only on the protocol.

---

## Open questions for a provider (ask before integrating)

**vIBAN model**
- Per-invoice vs per-exporter virtual IBANs — is per-invoice issuance supported,
  and is there a cap / cost per account? (We map 1:1 to invoice today.)
- Are accounts reusable/closeable, and what's the lifecycle?

**Settlement & finality**
- When is an inbound credit *final* vs reversible (ACH return window, wire recall)?
  We currently settle on the webhook — do we need a hold/clearing period first?
- Webhook delivery guarantees: at-least-once? signed how (header, scheme)? replay window?

**FX & ramp**
- RLUSD↔MXNB: is it a locked quote or executed-at-market? What's the spread, and
  is it disclosed pre-trade so we can show the exporter the exact amount?
- Is the on-chain leg actually on XRPL today, or off-chain with on-chain
  *settlement* later? (Per our own research, MXNB on XRPL is roadmap — confirm.)

**Payout rails into Mexico**
- SPEI payout support, cut-off times, limits, and per-payout fees?
- Beneficiary onboarding — does the exporter need to be a customer of the partner,
  or can we instruct payout to any CLABE?

**Commercials & access**
- Fee schedule (account, FX spread, payout), minimums, settlement currency of fees.
- Sandbox availability + how to get test credentials; production go-live requirements.
- Safeguarding model (e-money vs client-money) and what regulator/licence covers it.

---

## Security & compliance notes

- **We never custody fiat.** Funds sit at the licensed partner against vIBANs we
  only *map*. The ledger here mirrors value; it is not custody.
- **KYC/KYB/sanctions** are the partner's responsibility; we consume their verdict.
- **Webhooks are signed** (HMAC-SHA256 over the raw body) and verified with a
  constant-time compare before any state changes; bad signatures are rejected with
  zero side effects.
- **Idempotency everywhere** money or chain actions occur (unique webhook ids,
  unique settlement legs, outbox dedupe keys, ledger checks before payout).
- **Least data**: we store mappings + ledger + tx references, not card/bank
  credentials and not custodied balances.
- **No secrets in code**: all credentials are env-sourced with TODOs; the only
  baked-in value is a local dev HMAC secret used solely so the offline simulation
  can sign its own test webhooks.
