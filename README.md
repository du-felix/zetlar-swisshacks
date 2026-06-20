# zetlar · Underwriting engine for export receivables on XRPL

**zetlar** is an **underwriting engine** for Mexican export receivables that funds
and trades its paper on **XRPL's lending protocol**, with an **autonomous agent**
executing underwriting-driven rules. Built on the **XRP Ledger (XRPL)** for
Ripple's SwissHacks 2026 case. Its edge is pricing receivables better than the
market using CFDI/SAT/RUG + buyer-confirmation; the lending protocol is the
marketplace where that underwritten paper is funded; the agent executes the rules.

The on-chain stack is real and validated on Devnet: two self-issued tokens
(**USD**, an RLUSD stand-in, and **MXN**), an **AMM** (XLS-30) for USD↔MXN FX, an
**XLS-65 Single-Asset Vault** as the lender pool, an **XLS-66 Lending Protocol**
broker that originates each advance as a loan, the verified receivable tokenized as
an **XLS-33 MPToken**, and **XLS-70 Credentials** for on-chain KYC. The exporter
gets paid in USD or pesos (converted on-chain); when the buyer pays, the loan
repays the pool with yield. An **autonomous agent** auto-funds invoices the instant
they clear the underwriting gate, inside spending/compliance/audit guardrails.

> **What's live vs simulated, and the lending-protocol risk model:** see
> [`FINDINGS.md`](FINDINGS.md).

| Layer       | Tech                                  |
| ----------- | ------------------------------------- |
| Frontend    | React + Vite + TypeScript, `xrpl.js`  |
| Backend     | Django + Django REST Framework, `xrpl-py` |
| Database    | Postgres (SQLite fallback for dev)    |
| Ledger      | XRPL Devnet                           |

## Quick start

```bash
# 1. Backend  (http://localhost:8000)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py xrpl_check          # confirm Devnet connectivity
python manage.py seed_demo --reset   # stand up the full demo on Devnet (takes a minute)
python manage.py runserver

# 2. Frontend (http://localhost:5173) — in a second terminal
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

`seed_demo` faucet-funds the demo actors (issuer, market maker, broker, two
lenders, exporter, buyer) and stands up the on-chain stack: the USD/MXN AMM, the
XLS-65 lender vault (funded by both lenders), the XLS-66 loan broker with
first-loss cover, and two export invoices awaiting financing. Re-run with `--reset`
to wipe and rebuild. It hits the public Devnet faucet, so give it a minute.

Open http://localhost:5173. The dashboard has three tabs:

- **Get paid** (exporter) — submit an invoice, choose USD or MXN payout, click
  *Get paid today* to finance it on-chain, then settle it; each step links to the
  transaction on the explorer.
- **Capital & rails** (lender) — pool TVL/utilization/yield, first-loss cover,
  lenders, and the live XLS-65 vault / XLS-66 broker / AMM objects with explorer
  links. The whole loop runs through Django → xrpl-py → XRPL.
- **Agent** — the autonomous underwriting agent: guardrails (kill switch, spending
  limits, cost-of-capital hurdle), a *Run agent cycle* button, and an explainable
  activity feed showing each decision (funded / blocked / skipped) with the
  on-chain proof underneath ("show the rails": human headline vs machine txns).

Run the agent as a background daemon instead of clicking:

```bash
cd backend && python manage.py run_agent          # poll every 15s, fund on-chain
python manage.py run_agent --once                 # single pass
```

## Documentation

Everything the team needs is in [`docs/`](docs/). Start with
[`docs/README.md`](docs/README.md). Project layout and commands live in
[`CLAUDE.md`](CLAUDE.md).

> **Devnet only.** This uses fake money and self-issued tokens (the XLS-65/66
> lending amendments are live on Devnet, not Testnet/Mainnet). Read
> [`docs/07-security.md`](docs/07-security.md) before going anywhere near Mainnet.
