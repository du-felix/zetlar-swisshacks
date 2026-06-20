# CLAUDE.md

Orientation for this repo. Full team docs live in [`docs/`](docs/README.md).

## What this is

A full-stack fintech starter on the **XRP Ledger (XRPL)** — Ripple's SwissHacks
case. Core idea: **XRPL is the settlement rail; Postgres holds the business
state.** Backend signs/submits to XRPL via `xrpl-py`; frontend reads the ledger
via `xrpl.js`. Everything runs on **Testnet**.

## Stack

| Layer    | Tech | XRPL lib |
| -------- | ---- | -------- |
| Frontend | React + Vite + TypeScript | `xrpl.js` v5 |
| Backend  | Django 5 + Django REST Framework | `xrpl-py` v5 |
| Database | Postgres (auto-falls back to SQLite in dev) | — |
| Ledger   | XRPL Testnet (`s.altnet.rippletest.net`) | — |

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
│   ├── .env.example            copy to .env (defaults: SQLite + Testnet)
│   ├── requirements.txt
│   ├── manage.py
│   ├── config/                 Django project: settings.py, urls.py, asgi/wsgi
│   └── apps/
│       ├── core/               health check  → GET /api/health/
│       ├── invoices/           BUSINESS STATE (Postgres): Invoice model + CRUD
│       └── xrpl_gateway/       THE ONLY CODE THAT TALKS TO XRPL
│           ├── services.py       ← all xrpl-py calls live here (the seam)
│           ├── views.py          REST API: status, wallets, accounts, payments
│           ├── models.py         XrplWallet, OnChainPayment
│           └── management/commands/xrpl_check.py   connectivity smoke test
│
└── frontend/                  ← React + Vite app
    ├── .env.example            copy to .env.local
    └── src/
        ├── App.tsx             dashboard: ledger status, wallets, send payment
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
| `python manage.py xrpl_check` | Verify XRPL Testnet connectivity |
| `python manage.py migrate` | Apply DB schema |
| `python manage.py seed_risk_demo` | Score all invoices + add a REVIEW & DECLINE demo case |
| `python manage.py createsuperuser` | Django admin login (`/admin/`) |
| `npm run dev` / `npm run build` | Frontend dev server / type-check + build |

## API surface (all under `/api/`)

| Method | Path | Purpose |
| ------ | ---- | ------- |
| GET | `/health/` | Liveness + which XRPL network |
| GET | `/xrpl/status/` | Live ledger/server status |
| GET/POST | `/xrpl/wallets/` | List / create+faucet-fund a Testnet wallet |
| GET | `/xrpl/accounts/<address>/` | Live balance from the ledger |
| POST | `/xrpl/payments/` | Send XRP `{source_address, destination, amount_xrp}` |
| CRUD | `/invoices/` | Invoice business records (DRF router) |
| GET | `/risk/invoices/<id>/` | Underwriting assessment (get-or-compute) |
| POST | `/risk/invoices/<id>/assess/` | (Re)score; sets the risk-priced advance rate |
| POST | `/risk/invoices/<id>/import-cfdi/` | Re-pull CFDI feed, rescore |
| POST | `/risk/invoices/<id>/refresh-credit/` | Re-pull credit bureau, rescore |

## Conventions that matter (full list in docs/05)

- **All `xrpl-py` calls go through `apps/xrpl_gateway/services.py`.** Views stay thin.
- **All frontend→backend calls go through `src/lib/api.ts`** (typed).
- **Testnet only. Never commit a `.env` or a seed (`s…`).** See [docs/07](docs/07-security.md).
- **Branch off `staging` (the default branch); promote `staging`→`main` via PR. Never push to `main` directly.** See [docs/05](docs/05-team-conventions.md).
- Money: use `Decimal`/strings, convert to drops explicitly, wait for `validated`.

## Gotchas

- `xrpl-py` is installed at the venv path (`backend/.venv`); activate it before `manage.py`.
- The DB is **SQLite until `POSTGRES_HOST` is set** — then it's Postgres, no code change.
- Issued-token currency codes >3 chars (e.g. RLUSD) must be **40-char hex**, not ASCII ([docs/06](docs/06-xrpl-recipes.md)).
- Public Testnet nodes rate-limit; don't hammer them in a loop.
