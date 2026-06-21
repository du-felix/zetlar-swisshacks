# Custodial / fiat-only capital for the structured fund — design

**Date:** 2026-06-21
**Status:** approved (brainstorm)

## Problem

`apps/fund` already implements a tranched, evergreen receivables fund on top of
the XLS-65 vault + XLS-66 broker (senior = vault depositors, junior = first-loss
cover + JUNIOR MPT) with a projection engine (`engine.py`). But both
`senior_deposit` and `junior_deposit` **faucet a per-investor wallet and mint USD
to it** — i.e. the investor still touches crypto and effectively self-custodies.
For an institutional investor (e.g. JPMorgan) this is wrong: the investor should
send **fiat only**, and a **qualified custodian** should hold the on-chain assets.
Float is the manager/originator and never custodies investor capital.

## Goal

Enhance the existing `apps/fund` so investor capital enters **fiat-only**, with a
single **custodian** wallet holding the omnibus on-chain position for both
tranches. Keep the existing tranche structure, committed-capital accounting, and
projection engine unchanged. Add **senior redemption** (fiat-out) to complete the
round-trip. Backend only (API + tests); no UI this round.

## Decisions (from brainstorming)

- **Enhance `apps/fund`** (not a new parallel fund).
- **Both tranches** become custodial/fiat-only on the deposit path.
- **Committed-capital accounting** stays (existing `Lender` / `JuniorLender`
  rows + the engine's projection). **No units/NAV.**
- **Senior redemption** in scope; **junior redemption deferred** (withdrawing
  XLS-66 first-loss cover can breach cover-ratio constraints mid-book).

## Non-goals (YAGNI)

- No units / NAV-per-unit.
- No junior redemption this round.
- No frontend this round.
- No change to `engine.py`, `EngineRun`, `run_engine`, or the projection math.
- The two tranche-deposit endpoints keep their current signatures and routes.

## Roles / wallets

- **`custodian`** *(new XrplWallet)* — the qualified custodian. The **only**
  wallet that holds fund assets: it is the sole vault depositor (senior) and the
  sole holder of JUNIOR MPT (junior). All `vault_deposit` / `vault_withdraw` and
  the JUNIOR MPT receipt happen on the custodian.
- **`broker`** *(existing)* — **Float as manager/originator**: owns the vault +
  XLS-66 broker, posts cover, mints JUNIOR MPT, originates loans. Holds no
  tranche claim.
- **`issuer`** *(existing)* — stand-in for the regulated RLUSD issuer: mints
  RLUSD to the custodian on deposit (fiat→RLUSD), receives it back on redemption
  (RLUSD→fiat). In production this is Ripple, not Float.
- **Investors** — off-chain `Lender` (senior) / `JuniorLender` (junior) rows
  only. No per-investor wallet, no seed, no minting to an investor.

## Architecture

All changes are in `apps/fund` (orchestration) + `apps/xrpl_gateway` (the
`custodian` wallet + seeding). **All `xrpl-py` stays in
`apps/xrpl_gateway/services.py`** — `fund/services.py` only calls existing
helpers (`set_trust_line`, `send_iou`, `vault_deposit`, `vault_withdraw`,
`loan_broker_cover_deposit`, `authorize_mpt`, `send_mpt`, `vault_info`). No new
XRPL primitives required.

### `fund/services.py` changes

**`senior_deposit(pool, name, amount)` — rewrite to custodial:**
1. Resolve `custodian` + `issuer` wallets.
2. Ensure custodian USD trust line (`set_trust_line`, idempotent).
3. Issuer mints RLUSD → **custodian** (`send_iou(issuer.seed, custodian.address, USD, issuer.address, amt)`) — simulates fiat→RLUSD.
4. Custodian omnibus deposit: `vault_deposit(custodian.seed, lp.vault_id, USD, issuer.address, amt)`; require `validated` + `tesSUCCESS`.
5. Record the off-chain investor: `Lender.objects.create(name=name, address=custodian.address, deposited=amt)`. (No per-investor wallet created.)
6. Return `{tranche:"senior", lender_id, custodian_address, deposited, tx_hash, engine_result}`.

**`junior_deposit(pool, name, amount)` — rewrite to custodial:**
1. Resolve `custodian`, `issuer`, `broker`.
2. Ensure custodian trust line.
3. Issuer mints RLUSD → custodian (`amt`).
4. Custodian routes to broker: `send_iou(custodian.seed, broker.address, USD, issuer.address, amt)`; broker posts first-loss cover: `loan_broker_cover_deposit(broker.seed, lp.loan_broker_id, USD, issuer.address, amt)`.
5. JUNIOR MPT to the **custodian**: `authorize_mpt(custodian.seed, pool.junior_issuance_id)` (idempotent — only the first deposit needs it) then `send_mpt(broker.seed, custodian.address, pool.junior_issuance_id, tokens)` where `tokens = int(amt)`.
6. Record: `JuniorLender.objects.create(pool=pool, name=name, address=custodian.address, committed=amt, junior_tokens=tokens, cover_tx_hash, mint_tx_hash)`.
7. Return as today plus `custodian_address`.

**`senior_redeem(pool, lender_id, amount)` — new:**
1. Load the `Lender` row (404 if missing); reject `amount > lender.deposited` (400) and non-positive `amount` (400).
2. Custodian withdraws: `vault_withdraw(custodian.seed, lp.vault_id, USD, issuer.address, amt)`; require `validated` + `tesSUCCESS` (else 502).
3. Simulate RLUSD→fiat: custodian returns RLUSD to issuer `send_iou(custodian.seed, issuer.address, USD, issuer.address, amt)` (best-effort; the withdraw is the authoritative leg).
4. `lender.deposited -= amt`; delete the row when it reaches 0 (or leave at 0 — leave at 0 for an audit trail).
5. Return `{tranche:"senior", lender_id, redeemed:amt, remaining:lender.deposited, tx_hash}`.

`live_capital` and `run_engine` are unchanged — senior capital is still
`vault_info.assets_total` (now entirely custodian-held) and junior is still
JUNIOR MPT outstanding (now custodian-held); both read the same way.

### `fund/views.py` + `fund/urls.py`

- `senior_deposit` / `junior_deposit` views: unchanged signatures; they call the
  rewritten services. (Response gains `custodian_address`.)
- **New** `senior_redeem` view + route `path("fund/senior/redeem/", views.senior_redeem)`
  taking `{lender_id, amount}`.

### `apps/xrpl_gateway` — custodian wallet

- `seed_demo` (in `apps/invoices/management/commands/seed_demo.py`) creates a
  faucet-funded `custodian` wallet with a USD trust line, alongside the existing
  roles. Small addition; no other seed behavior changes.

## Error handling

- No `StructuredPool` / `LendingPool` seeded → 503 (`Run seed_demo`).
- `custodian` / `issuer` / `broker` wallet missing → 503 with a clear message.
- `amount` non-numeric or ≤ 0 → 400.
- Senior redeem: `lender_id` not found → 404; `amount > deposited` → 400.
- Vault deposit/withdraw not `validated` / not `tesSUCCESS` → 502.

## Testing (`apps/fund/tests_*.py`; `xrpl_gateway.services` mocked — no Devnet)

- **Senior deposit is custodial:** `vault_deposit` is called with the
  **custodian** seed (not a freshly fauceted wallet); **no new per-investor
  `XrplWallet`** is created; a `Lender` row is written with `address ==
  custodian.address`; `create_funded_wallet` is **not** called.
- **Junior deposit is custodial:** cover + JUNIOR MPT go through the custodian
  (mint to `custodian.address`); a `JuniorLender` row is written; no per-investor
  wallet.
- **Senior redemption:** `vault_withdraw` called with the custodian seed for the
  amount; `Lender.deposited` decremented; redeem > deposited → 400; unknown
  `lender_id` → 404.
- **Validation:** non-numeric / ≤ 0 amount → 400; a non-`tesSUCCESS` vault tx →
  502.
- **No investor crypto:** assert no `XrplWallet` rows labelled `senior:*` /
  `junior:*` are created by the new flows.

Mock the `xrpl_gateway.services` layer: `vault_deposit` / `vault_withdraw` /
`send_iou` / `set_trust_line` / `loan_broker_cover_deposit` / `authorize_mpt` /
`send_mpt` return canned `TxResult`s (`validated=True`,
`engine_result="tesSUCCESS"`, a `tx_hash`); `vault_info` returns a controllable
`assets_total`. This isolates the orchestration from the ledger.

## Demo simplifications (explicit)

- Investor fiat is off-chain numbers only (no real fiat rail).
- fiat↔RLUSD = the issuer minting / receiving RLUSD on the custodian, on Devnet.
- Senior capital = vault `assets_total`, now entirely custodian-held (single
  custodian, single fund).

## Affected files

- `backend/apps/fund/services.py` — rewrite `senior_deposit` / `junior_deposit`
  to custodial; add `senior_redeem`.
- `backend/apps/fund/views.py` — add `senior_redeem` view (existing deposit views
  unchanged).
- `backend/apps/fund/urls.py` — add the senior-redeem route.
- `backend/apps/fund/tests_custodial.py` — new tests.
- `backend/apps/invoices/management/commands/seed_demo.py` — seed the `custodian`
  wallet.
