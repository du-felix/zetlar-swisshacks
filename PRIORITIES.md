# 🎯 Build Priorities — read this first

> North-star for the team (humans + agents) building the MX→US receivables
> factoring demo on XRPL. Keep this file on `main` so everyone sees the same plan.

## The demo we are building toward

A Mexican exporter finances a US-buyer invoice and sees **"$194,000 arrived"** —
while underneath, real on-chain rails settle it. The pitch: **real-world-data
underwriting + invisible crypto.** Get the spine bulletproof before polishing.

## Priorities (in order — get each bulletproof before the next)

1. **The on-chain spine on DevNet** — `verify → mint invoice token → vault advance
   in RLUSD → escrow → repay`. This is the backbone; make it rock-solid first.
2. **The CFDI/SAT verification call wired into the flow** — even against a stub
   that returns a **real SAT response shape**. This is our single most
   differentiated technical element: no other team will have a real-world-data
   underwriting gate. *(Backend service for this already exists — see below.)*
3. **A RUG / double-pledge check** — even a simple internal-registry version — so
   **"fraud designed out"** is *demonstrated*, not just claimed. *(Also already
   built — see below.)*
4. **The "show the rails" toggle** — exporter sees "$194,000 arrived"; flip it and
   the on-chain reality appears underneath. This is our creativity score (15%) and
   the "invisible crypto" thesis made tangible. **(Frontend — owned by the app
   agent.)**

## What already exists to support #2 and #3 (backend, on `staging`/feature branch)

The underwriting backend is built and tested — wire into it, don't rebuild it:

- **`apps/verification`** — the gate. `verify_invoice(invoice) → {approved,
  reasons[], signals{}}`. Runs SAT/CFDI (REAL public SOAP call, verified live),
  internal-registry + RUG double-pledge check, and PPD/PUE + Complemento de Pago
  payment state. Structural anti-double-financing via a DB partial-unique
  constraint. Re-poll + settlement handlers for post-advance lifecycle.
- **`apps/risk/decisioning.py`** — buyer-anchored credit model.
  `assess_invoice(invoice, buyer, exporter, context) → {decision, advance_rate,
  limit, expected_loss, priced_spread, requires_insurance, ...}`. Explicit weights
  in `weights.py`; insurance unit-economics in `economics.py`.
- Verify it: `python manage.py assess_scenarios` and `python manage.py test`.

> The clean call order is **verify → assess → set `advance_rate` → run the XRPL
> finance flow**. A single orchestration entry point + REST endpoints are being
> added so the on-chain spine (#1) can call one function. (Tracked by the
> underwriting agent.)

## Lanes (avoid collisions)

| Lane | Owner | Surface |
| ---- | ----- | ------- |
| Frontend app + "show the rails" toggle | app agent | `frontend/` |
| On-chain spine (mint/vault/escrow/repay) | XRPL agent | `apps/xrpl_gateway/` |
| Underwriting: verification + risk decisioning + wiring | underwriting agent | `apps/verification/`, `apps/risk/` |

## Heads-up: two risk models currently coexist

`apps/risk/scoring.py` (the original 5-factor scorecard, wired into the live
finance flow) **and** `apps/risk/decisioning.py` (the newer buyer-anchored model,
not yet wired). The plan is to make `decisioning` the source of truth and have the
finance flow consume it. Don't wire new code to `scoring.py` without checking in.

## Ground rules

- **DevNet/Testnet only.** Never Mainnet, never commit a seed (`s…`) or `.env`.
- Branch off `staging`; PR `staging → main`. Keep `main` runnable — it's the demo.
