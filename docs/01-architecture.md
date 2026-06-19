# 01 · Architecture

## TL;DR — does our stack (React+Vite / Django / Postgres) fit XRPL?

**Yes, all three fit. Keep them.** The only real decision is *where the XRPL
calls live*, and we've defaulted it for you (see below).

| Layer | Verdict | Notes |
| ----- | ------- | ----- |
| React + Vite | ✅ Perfect | `xrpl.js` is the flagship XRPL lib and runs in the browser — ideal for wallet UX, live ledger reads, and Xaman. |
| Postgres | ✅ Perfect, essential | Holds the real business state. XRPL can't and shouldn't store your invoices, users, KYC, or loan terms. |
| Django | ✅ Works well | Official `xrpl-py` covers payments, tokens, escrow, and signing. No need to learn a new backend under time pressure. |

## The one mental model that matters

> **XRPL = money movement / settlement layer.
> Django + Postgres = the actual business.**

Most teams over-engineer "on-chain." Keep your logic off-chain and use XRPL only
for what genuinely benefits from a shared ledger: **payments, token settlement,
and escrow.** An invoice's amount, debtor, due date, and status live in
Postgres; the ledger just records the one event that moved the money.

This scaffold encodes the split deliberately:

- `apps/invoices/` — business state in Postgres (the "what" and "who").
- `apps/xrpl_gateway/` — the only code that talks to the ledger (the "money moved").

## System diagram

```mermaid
flowchart LR
    subgraph Browser
        UI[React + Vite UI]
        XJS[xrpl.js — read-only ledger calls / Xaman]
    end
    subgraph Server
        API[Django REST API]
        GW[xrpl_gateway service layer — xrpl-py]
        DB[(Postgres\nbusiness state)]
    end
    XRPL[(XRP Ledger\nTestnet)]

    UI -->|REST /api| API
    API --> DB
    API --> GW
    GW -->|sign + submit tx| XRPL
    XJS -->|account_info, subscribe| XRPL
```

## The integration-language decision (already made)

- `xrpl.js` (TS) is the most complete, best-documented client.
- `xrpl-py` is official and covers everything we need for a hackathon, trailing
  slightly on the newest features.
- **Our default:** Django + `xrpl-py` for backend signing/submission; `xrpl.js`
  in React for client-side reads and (optionally) Xaman non-custodial signing.

You don't have to touch this. If you later want one language end-to-end, the
fallback is a small Node service for XRPL — but that's a second backend, so avoid
it unless you hit a wall.

## Two caveats we've planned around

1. **Ledger monitoring uses WebSockets**, and Django isn't async-first. For live
   updates, run a standalone listener (a small script using `xrpl-py`'s async
   client, or a management command) that writes to Postgres — see
   [recipe in 06](06-xrpl-recipes.md#listen-to-the-ledger). Or just read
   client-side with `xrpl.js`.
2. **On-chain smart contracts** (automated lending/liquidation logic) live on the
   **XRPL EVM sidechain** (Solidity + Hardhat/MetaMask) — a different paradigm.
   For a hackathon, **skip it**: off-chain logic + native escrow demos faster and
   breaks less. See [02](02-xrpl-primer.md#when-you-actually-need-smart-contracts).

## Request lifecycle (worked example: "send a payment")

1. React calls `POST /api/xrpl/payments/` with `{source_address, destination, amount_xrp}`.
2. `apps/xrpl_gateway/views.py` looks up the custodial wallet in Postgres.
3. `services.send_xrp()` signs with `xrpl-py` and `submit_and_wait()`s on Testnet.
4. The validated tx hash + result is stored as an `OnChainPayment` row.
5. React renders the result with an explorer link.

Every XRPL interaction follows this shape: **API → service layer → ledger →
persist the result.** Keep `xrpl-py` calls inside `services.py` so the rest of
the codebase never imports it directly.
