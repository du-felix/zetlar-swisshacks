# Deployment

Hosting: **frontend → Vercel**, **backend → Railway**, **database → Supabase**.
The backend still talks to **XRPL Devnet** (no change). The code is already
production-ready (WhiteNoise static, `DATABASE_URL`, gunicorn, CORS/CSRF env) —
this is the click-through.

```mermaid
flowchart LR
    U[Browser] --> V[Vercel · React/Vite]
    V -->|/api over HTTPS| R[Railway · Django + gunicorn]
    R -->|SQL over SSL| S[(Supabase · Postgres)]
    R -->|xrpl-py| X[(XRPL Devnet)]
```

Order matters: **Supabase → Railway → Vercel → wire CORS → seed → verify.**

---

## 1. Supabase (database)

1. Create a project. Pick a strong DB password (save it).
2. **Settings → Database → Connection string → "Session pooler"** (port **5432**).
   Copy the URI. It looks like:
   ```
   postgresql://postgres.abcdxyz:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
   ```
   Replace `[YOUR-PASSWORD]` with your DB password. **This is your `DATABASE_URL`.**

> ⚠️ Use the **Session pooler (5432)**, not the Transaction pooler (6543). Django
> migrations need session mode. (The app also sets `DISABLE_SERVER_SIDE_CURSORS`
> defensively, but session mode is the supported path.) SSL is enforced in code.

## 2. Railway (backend)

1. **New Project → Deploy from GitHub repo** → pick `du-felix/swisshacks`.
2. In the service **Settings**:
   - **Root Directory:** `backend`
   - **Branch:** `staging` (or `main` if you promote first — see bottom)
   - Builder: Nixpacks (default). The `Procfile` runs migrate + collectstatic +
     gunicorn automatically; `.python-version` pins Python 3.12.
3. **Variables** — add these (generate the secret with
   `python -c "import secrets; print(secrets.token_urlsafe(50))"`):

   | Key | Value |
   | --- | --- |
   | `DJANGO_SECRET_KEY` | *(generated)* |
   | `DJANGO_DEBUG` | `False` |
   | `DATABASE_URL` | *(Supabase session-pooler URI from step 1)* |
   | `CORS_ALLOWED_ORIGIN_REGEX` | `^https://.*\.vercel\.app$` |
   | `XRPL_NETWORK` | `devnet` |
   | `XRPL_JSON_RPC_URL` | `https://s.devnet.rippletest.net:51234` |
   | `XRPL_WS_URL` | `wss://s.devnet.rippletest.net:51233` |
   | `XRPL_EXPLORER_TX_BASE` | `https://devnet.xrpl.org/transactions/` |
   | `XRPL_STABLECOIN_CURRENCY` | `USD` |

   (Railway injects `PORT` and `RAILWAY_PUBLIC_DOMAIN` for you — the app trusts its
   own domain and binds `$PORT` automatically.)
4. Under **Settings → Networking**, click **Generate Domain**. You'll get
   `https://<something>.up.railway.app`. **This is your backend URL.**
5. Confirm it's live: open `https://<backend>/api/health/` → JSON `{"status":"ok"...}`.

## 3. Vercel (frontend)

1. **Add New → Project** → import `du-felix/swisshacks`.
2. Settings:
   - **Root Directory:** `frontend`
   - Framework preset: **Vite** (auto-detected). Build `npm run build`, output `dist`.
   - **Branch:** same as Railway (`staging` or `main`).
3. **Environment Variables** (Production + Preview):

   | Key | Value |
   | --- | --- |
   | `VITE_API_BASE_URL` | `https://<backend>.up.railway.app/api` |

   > ⚠️ Vite inlines env vars **at build time**. If you change this later, you must
   > **redeploy**, not just save.
4. Deploy. You'll get `https://<project>.vercel.app`. **This is your app URL.**

## 4. Wire CORS

The `CORS_ALLOWED_ORIGIN_REGEX=^https://.*\.vercel\.app$` you set in step 2 already
allows every `*.vercel.app` URL — so the frontend can call the backend with no
further change. If you add a **custom domain**, also set on Railway:
```
CORS_ALLOWED_ORIGINS=https://yourdomain.com
CSRF_TRUSTED_ORIGINS=https://yourdomain.com
```
(Comma-separate multiple values.)

## 5. Seed the demo on the hosted database

Migrations run automatically on each Railway deploy. Seed the demo data **once**
against the Supabase DB. Easiest — from your machine in `backend/` (your local
`.env` already has the Devnet XRPL config), override just the DB:

```bash
cd backend
DATABASE_URL="<supabase session-pooler URI>" .venv/bin/python manage.py seed_demo
# optional admin login:
DATABASE_URL="<...>" .venv/bin/python manage.py createsuperuser
```

This creates the issuer/vault/supplier wallets on Devnet and the
`INV-2026-0042` invoice in Supabase. To reset between demos, add `--reset`.

## 6. Verify

1. `https://<backend>/api/health/` → ok.
2. `https://<backend>/api/invoices/` → the seeded invoice (draft).
3. Open the **Vercel URL** → the dashboard loads the invoice → click **Get paid
   today** → it settles on Devnet → the on-chain receipt + explorer link appear.

---

## Env var reference

**Railway (backend):** `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=False`, `DATABASE_URL`,
`CORS_ALLOWED_ORIGIN_REGEX`, `XRPL_NETWORK`, `XRPL_JSON_RPC_URL`, `XRPL_WS_URL`,
`XRPL_EXPLORER_TX_BASE`, `XRPL_STABLECOIN_CURRENCY`.

**Vercel (frontend):** `VITE_API_BASE_URL`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Railway build fails on Python | `.python-version` pins 3.12; ensure Root Directory = `backend`. |
| `DisallowedHost` / 400 | Railway domain is auto-trusted; for a custom domain add it to `DJANGO_ALLOWED_HOSTS`. |
| Migrations hang / SSL errors | You used the **Transaction** pooler (6543). Switch `DATABASE_URL` to the **Session** pooler (5432). |
| Frontend can't reach API (CORS) | Check `CORS_ALLOWED_ORIGIN_REGEX` matches your Vercel domain; confirm `VITE_API_BASE_URL` ends in `/api` and you **redeployed** Vercel after setting it. |
| Admin/DRF pages unstyled (500) | `collectstatic` runs in the Procfile; check the Railway deploy log for it. |
| "Demo not seeded" on finance | Run step 5 against the Supabase `DATABASE_URL`. |
| Faucet 429 during seed | Devnet faucet rate limit — wait a minute and re-run `seed_demo --reset`. |

## Security note (hackathon)

This deploys publicly with **custodial Devnet wallets** (seeds in the DB) and
**`AllowAny`** API permissions — fine for a Devnet demo with worthless funds, not
for Mainnet. See [07-security.md](07-security.md) before going further.

## Branch note

Railway/Vercel deploy from the branch you select. Our work lives on **`staging`**;
`main` only moves on promotion ([05-team-conventions.md](05-team-conventions.md)).
Either point both platforms at `staging`, or promote first:
`gh pr create --base main --head staging --fill && gh pr merge --merge`.
