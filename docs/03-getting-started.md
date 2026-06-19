# 03 · Getting Started

Goal: backend + frontend + DB running locally in ~10 minutes.

## Prerequisites

- **Python 3.11+** (repo verified on 3.13)
- **Node 18+** (repo verified on 24)
- **Docker** — *optional*. Without it, the backend uses SQLite automatically.
- A clone of this repo and a terminal.

## 1. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                 # defaults work out of the box (SQLite + Testnet)
python manage.py migrate
python manage.py xrpl_check          # should print "Connected to XRPL ✓"
python manage.py runserver           # http://localhost:8000
```

Sanity checks:
- http://localhost:8000/api/health/ → `{"status": "ok", ...}`
- http://localhost:8000/api/xrpl/status/ → live ledger index
- http://localhost:8000/admin/ → Django admin (after `createsuperuser`)

## 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev                          # http://localhost:5173
```

Open http://localhost:5173. You should see the ledger status fill in. Click
**"Create funded Testnet wallet"**, then send a payment between two wallets —
the round trip goes React → Django → `xrpl-py` → XRPL and back with an explorer
link.

## 3. Postgres (optional, recommended once the team is collaborating)

SQLite is fine for solo dev. Switch to Postgres when you want everyone on the
same schema/behavior:

```bash
docker compose up -d                 # Postgres on :5432, Adminer UI on :8080
```

Then in `backend/.env`, uncomment the `POSTGRES_*` block (values already match
`docker-compose.yml`) and re-run `python manage.py migrate`. The backend detects
`POSTGRES_HOST` and switches engines automatically — no code change.

**No Docker?** Install Postgres via Homebrew instead:
```bash
brew install postgresql@16 && brew services start postgresql@16
createdb swisshacks
```
…then set the `POSTGRES_*` vars accordingly. Or just stay on SQLite — it's a
valid choice for the whole hackathon.

## Common issues

| Symptom | Fix |
| ------- | --- |
| `xrpl_check` hangs/fails | Network/proxy blocking Testnet. Try Devnet endpoints in `.env`, or a hotspot. |
| Frontend CORS error | Backend not running, or origin not in `CORS_ALLOWED_ORIGINS`. Default allows `:5173`. |
| `account not found` when paying | The source wallet isn't funded yet. Create it via the UI / faucet first. |
| Payment returns `tecUNFUNDED` / reserve error | Account would drop below its XRP reserve. Use a smaller amount or fund more. |
| `npm run dev` port in use | Vite picks the next free port — check the terminal for the actual URL. |
| Postgres `connection refused` | `docker compose up -d` not run, or `POSTGRES_HOST` set without a DB running. |

## Useful commands

```bash
# Backend
python manage.py xrpl_check          # verify ledger connectivity
python manage.py createsuperuser     # admin login
python manage.py makemigrations && python manage.py migrate

# Frontend
npm run dev                          # hot-reload dev server
npm run build                        # type-check (tsc) + production build
npm run lint                         # eslint
```
