# CLAUDE.md

Orientation for this repo. Full team docs live in [`docs/`](docs/README.md).

## What this is

**Float** — invoice financing for Mexican exporters selling to US buyers, built on
the **XRP Ledger (XRPL)**. Ripple's SwissHacks case. Core idea: **XRPL is the
settlement, FX, and lending rail; Postgres holds the business state.** It runs a
real on-chain DeFi stack: two self-issued tokens (**USD**, an RLUSD stand-in, and
**MXN**), an **AMM** (XLS-30) for USD↔MXN FX, an **XLS-65 Single-Asset Vault** as
the lender liquidity pool, and an **XLS-66 Lending Protocol** broker that
originates each invoice advance as a loan. Backend signs/submits to XRPL via
`xrpl-py`; frontend reads the ledger via `xrpl.js`. Everything runs on **Devnet**.

## Stack

| Layer    | Tech | XRPL lib |
| -------- | ---- | -------- |
| Frontend | React + Vite + TypeScript | `xrpl.js` v5 |
| Backend  | Django 5 + Django REST Framework | `xrpl-py` v5 |
| Database | Postgres (auto-falls back to SQLite in dev) | — |
| Ledger   | XRPL Devnet (`s.devnet.rippletest.net`) | — |

## Where everything sits

```
swisshacks/
├── CLAUDE.md                  ← you are here (repo orientation)
├── README.md                  ← quick start
├── docker-compose.yml         ← Postgres + Adminer (optional; SQLite works without it)
├── docs/                      ← TEAM HANDBOOK — start at docs/README.md
│   ├── 01-architecture.md       stack rationale, mental model, system diagram
│   ├── 02-xrpl-primer.md        XRPL concepts, RLUSD, escrow, networks, libs
│   ├── 03-getting-started.md    run it locally + troubleshooting
│   ├── 04-product.md            product directions, MVP scope, demo script
│   ├── 05-team-conventions.md   git flow, code style, 5-dev ownership
│   ├── 06-xrpl-recipes.md       copy-paste snippets (py + js)
│   ├── 07-security.md           keys, reserves, idempotency, do-not-do list
│   ├── 08-challenge-brief.md    OFFICIAL Ripple challenge (verbatim, canonical)
│   └── 09-strategy-and-ideas.md what the brief rewards + 3 candidate directions (decision open)
│
├── backend/                   ← Django project
│   ├── .venv/                   virtualenv (gitignored)
│   ├── .env.example            copy to .env (defaults: SQLite + Devnet)
│   ├── requirements.txt
│   ├── manage.py
│   ├── config/                 Django project: settings.py, urls.py, asgi/wsgi
│   └── apps/
│       ├── core/               health check (→ GET /api/health/) + PlatformKeyWhenConfigured permission
│       ├── invoices/           BUSINESS STATE (Postgres): Invoice model + CRUD + finance/settle + banking/KYC
│       ├── risk/               scorecard + PD/LGD/EAD decisioning, SAT/CFDI validation, credit connectors
│       ├── verification/       canonical underwriting pipeline (the rich model the agent funds on)
│       ├── agent/              autonomous financing agent (single-flight loop + guardrails)
│       ├── fund/               "Zetlar Yield" structured pool: senior/junior waterfall + cycle engine
│       ├── integrations/       inbound invoice connectors (Belvo, Facturama) + webhook ingestion
│       └── xrpl_gateway/       THE ONLY CODE THAT TALKS TO XRPL
│           ├── services.py       ← all xrpl-py calls: payments, AMM/FX, vault, lending
│           ├── views.py          REST API: status, wallets, accounts, payments, pool, fx
│           ├── models.py         XrplWallet, LendingPool, Lender, OnChainPayment, IdempotencyKey
│           ├── xaman.py          non-custodial Xaman (XUMM) address-proof sign-in
│           └── management/commands/   xrpl_check (smoke test) + seed_demo (full demo)
│
└── frontend/                  ← React + Vite app
    ├── .env.example            copy to .env.local
    └── src/
        ├── App.tsx             two-tab dashboard: "Get paid" (exporter) + "Capital & rails"
        ├── components/         InvoiceCard, NewInvoiceDialog, FxWidget, PoolPanel, …
        ├── lib/api.ts          ← typed client for the Django API (the seam)
        └── lib/xrpl.ts         direct read-only ledger access + explorer links
```

**Two seams the whole team builds against:**
`frontend/src/lib/api.ts` ↔ `backend/apps/xrpl_gateway/views.py` (HTTP contract),
and `backend/apps/xrpl_gateway/services.py` (the only XRPL boundary).

## Run it

```bash
# Backend → http://localhost:8000
cd backend && source .venv/bin/activate
cp .env.example .env && python manage.py migrate
python manage.py xrpl_check        # prints "Connected to XRPL ✓"
python manage.py runserver

# Frontend → http://localhost:5173  (second terminal)
cd frontend && cp .env.example .env.local && npm run dev
```

Postgres (optional): `docker compose up -d`, then uncomment `POSTGRES_*` in
`backend/.env`. Full steps + troubleshooting: [docs/03](docs/03-getting-started.md).

## Key commands

| Command | Does |
| ------- | ---- |
| `python manage.py xrpl_check` | Verify XRPL Devnet connectivity |
| `python manage.py seed_demo --reset` | Stand up the full demo on Devnet (vault, broker, AMM, lenders, invoices) |
| `python manage.py migrate` | Apply DB schema |
| `python manage.py seed_risk_demo` | Score all invoices + add a REVIEW & DECLINE demo case |
| `python manage.py run_agent` | Run the autonomous financing agent (polling loop; `--once` = single pass) |
| `python manage.py run_engine --advances 2` | Run the structured-pool origination engine: originate advances + project the book's cycle economics + tail |
| `python manage.py demo_collateral` | Tokenize a receivable, pledge a fraction of shares, then release + claim (both escrow paths) |
| `python manage.py createsuperuser` | Django admin login (`/admin/`) |
| `npm run dev` / `npm run build` | Frontend dev server / type-check + build |

## API surface (all under `/api/`)

Currency codes are the 3-char self-issued tokens **`USD`** (RLUSD stand-in) and
**`MXN`**.

| Method | Path | Purpose |
| ------ | ---- | ------- |
| GET | `/health/` | Liveness + which XRPL network |
| GET | `/xrpl/status/` | Live ledger/server status |
| GET/POST | `/xrpl/wallets/` | List / create+faucet-fund a Devnet wallet |
| GET | `/xrpl/accounts/<address>/` | Live balance from the ledger |
| POST | `/xrpl/payments/` | Send XRP `{source_address, destination, amount_xrp}` |
| GET | `/xrpl/pool/` | Live pool state: XLS-65 vault TVL/util, XLS-66 broker cover, lenders, AMM FX |
| POST | `/xrpl/pool/deposit/` | Add a lender to the vault `{name, amount}` (USD) |
| GET | `/xrpl/fx/?usd=N` | USD→MXN AMM quote vs. a typical bank rate |
| GET | `/xrpl/credentials/<address>/` | On-chain KYC status (XLS-70 Credentials) |
| CRUD | `/invoices/` | Invoice business records (DRF; `creditor_address` defaults to the exporter) |
| POST | `/invoices/<id>/finance/` | Originate the advance: XLS-66 loan → exporter, optional USD→MXN via AMM; also anchors the invoice + contract + a FINANCED credit event on-chain |
| POST | `/invoices/<id>/settle/` | Buyer pays, exporter repays the loan → principal+interest = lender yield; records a REPAID credit event on-chain |
| POST | `/invoices/<id>/accept-contract/` | US buyer accepts the financing contract on-chain (XLS-70 CredentialAccept) |
| POST | `/invoices/<id>/default/` | Mark a financed invoice defaulted on-chain → recorded in the exporter's credit history |
| POST | `/invoices/<id>/tokenize/` | Tokenize the receivable into MPT shares; escrow a fraction as collateral, keep the rest (retained interest) |
| POST | `/invoices/<id>/collateral/claim/` | Default path: pool finishes the escrow, claims the pledged shares |
| POST | `/invoices/<id>/collateral/release/` | Repay path: exporter cancels the escrow, reclaims the shares |
| GET | `/risk/invoices/<id>/` | Underwriting assessment (get-or-compute) |
| POST | `/risk/invoices/<id>/assess/` | (Re)score; sets the risk-priced advance rate (reads on-chain credit history live) |
| POST | `/risk/invoices/<id>/import-cfdi/` | Re-pull CFDI feed, validate vs SAT, rescore |
| POST | `/risk/invoices/<id>/refresh-credit/` | Re-pull credit bureau, rescore |
| GET | `/fund/` | "Zetlar Yield" structured pool: live capital stack, leverage, waterfall, senior/junior yields + CVaR tail (see docs/13) |
| POST | `/fund/senior/deposit/` | Add senior (vault) capital `{name, amount}` |
| POST | `/fund/junior/deposit/` | Add junior first-loss capital → cover + JUNIOR MPT `{name, amount}` |
| POST | `/fund/engine/run/` | Originate a batch of advances + project the cycle `{advances}` |
| GET | `/risk/exporters/<address>/history/` | Decrypted on-chain credit history (advances/repayments/defaults) + track-record summary |
| GET | `/agent/status/` | Autonomous agent: policy guardrails + stats + latest decisions |
| GET | `/agent/decisions/` | Full agent decision audit log |
| POST | `/agent/tick/` | Run one agent cycle now (funds eligible invoices on-chain) |
| POST | `/agent/policy/` | Update guardrails (kill switch, spending limits, cost-of-capital hurdle) |

## Conventions that matter (full list in docs/05)

- **All `xrpl-py` calls go through `apps/xrpl_gateway/services.py`.** Views stay thin.
- **All frontend→backend calls go through `src/lib/api.ts`** (typed).
- **Devnet only (XLS-65/66 live there, not Testnet). Never commit a `.env` or a seed (`s…`).** See [docs/07](docs/07-security.md).
- **Branch off `staging` (the default branch); promote `staging`→`main` via PR. Never push to `main` directly.** See [docs/05](docs/05-team-conventions.md).
- Money: use `Decimal`/strings, convert to drops explicitly, wait for `validated`.

## Gotchas

- `xrpl-py` is installed at the venv path (`backend/.venv`); activate it before `manage.py`.
- The DB is **SQLite until `POSTGRES_HOST` is set** — then it's Postgres, no code change.
- Issued-token currency codes >3 chars (e.g. RLUSD) must be **40-char hex**, not ASCII ([docs/06](docs/06-xrpl-recipes.md)).
- Public Devnet nodes + the faucet rate-limit; don't hammer them in a loop (`seed_demo` already paces faucet calls with backoff).
