# SwissHacks · XRPL Fintech

A full-stack starter for building a fintech product on the **XRP Ledger (XRPL)** —
Ripple's hackathon case. Settlement runs on XRPL; business logic and state live
in a conventional web stack.

| Layer       | Tech                                  |
| ----------- | ------------------------------------- |
| Frontend    | React + Vite + TypeScript, `xrpl.js`  |
| Backend     | Django + Django REST Framework, `xrpl-py` |
| Database    | Postgres (SQLite fallback for dev)    |
| Ledger      | XRPL Testnet                          |

## Quick start

```bash
# 1. Backend  (http://localhost:8000)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py xrpl_check        # confirm Testnet connectivity
python manage.py runserver

# 2. Frontend (http://localhost:5173) — in a second terminal
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:5173, create a faucet-funded Testnet wallet, and send a
payment — the full loop runs through Django → xrpl-py → XRPL.

## Documentation

Everything the team needs is in [`docs/`](docs/). Start with
[`docs/README.md`](docs/README.md). Project layout and commands live in
[`CLAUDE.md`](CLAUDE.md).

> **Testnet only.** This scaffold uses fake money. Read
> [`docs/07-security.md`](docs/07-security.md) before going anywhere near Mainnet.
