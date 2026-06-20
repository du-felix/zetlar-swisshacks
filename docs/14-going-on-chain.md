# 14 · Going on-chain for real — production readiness

Zetlar Yield (see [13](13-structured-product.md)) is a **fully working Devnet
proof-of-concept**: every layer is a real XRPL object, not a mock. This document is
the honest gap analysis between that PoC and a **mainnet, investable product** —
what is already real, what is stubbed, and exactly what has to change to ship.

Read it as the engineering + legal runway. Nothing here blocks the demo; everything
here blocks taking real money.

---

## 1. What is already real (and what is stubbed)

| Layer | On Devnet today | Production gap |
| ----- | --------------- | -------------- |
| Payments / settlement | Real XRPL `Payment` (XRP + issued tokens) | None — works on any network |
| FX (USD↔MXN) | Real **AMM (XLS-30)**, ~0.5% pool fee | Needs a regulated MXN stablecoin + real liquidity |
| Senior tranche | Real **XLS-65 vault** + share MPT | XLS-65 not yet on mainnet (see §3) |
| Lending / leverage | Real **XLS-66 broker + cover** | XLS-66 not yet on mainnet (see §3) |
| Junior tranche token | Real **XLS-33 MPT** | On mainnet — needs investor gating (§6) |
| Per-invoice collateral | Real **MPT-in-Escrow** (fractional shares) | Verify token-enabled escrow on mainnet (§3) |
| KYC | Real **XLS-70 Credentials** | Issuer must be a regulated KYC provider (§6) |
| Stablecoin | Self-issued **USD** (RLUSD stand-in) + **MXN** | → **RLUSD** + regulated MXN (§2) |
| Custody | Backend holds seeds in Postgres | **Must be replaced** — HSM/MPC (§4) |
| Default trigger | Backend reveals the escrow fulfillment | Needs an oracle / neutral agent (§5) |
| Underwriting feeds | CFDI/SAT, bureau, sanctions are **stubs** | Real connectors (§7) |
| Legal wrapper | None (demo) | True-sale, SPV, securities (§8) |

**The short version:** the *settlement, FX, tokenization, and collateral* rails can
go to mainnet today. The *vault + lending* rails are gated on two amendments not yet
live on mainnet. The *custody, default-oracle, KYC-issuer, and legal* layers are the
real work of becoming a regulated product.

---

## 2. The token layer — RLUSD + a regulated MXN

On Devnet we self-issue a 3-char `USD` (because **RLUSD is not on Devnet**) and a
self-issued `MXN`. On mainnet:

- **USD → RLUSD.** Ripple's regulated USD stablecoin is live on **XRPL mainnet**
  (and testnet). Swap the issuer + currency for the real RLUSD issuer. RLUSD's
  currency code is **>3 chars ⇒ 40-char hex** on the ledger (see
  [docs/06](06-xrpl-recipes.md)); our code already hex-encodes long codes, but every
  hard-coded `"USD"` in `settings.py` / `services.py` / `seed_demo.py` becomes the
  RLUSD `(currency_hex, issuer)` pair. Trust lines point at Ripple's issuer.
- **MXN → a regulated MXN stablecoin.** There is no first-party Ripple peso. Options:
  partner with an issuer (e.g. a Brale-style regulated issuer, MXNe, or a bank
  partner) and seed a **real USD/MXN AMM** with real depth, or route FX through an
  external venue and settle the result on-ledger. The AMM mechanics are identical;
  only the issuer + liquidity source change.
- The indicative `XRPL_FX_PEG` (18) is **only** used to seed the demo AMM. In
  production the rate is whatever the live pool / market gives — we already read it
  back from reserves rather than trusting the peg.

**Action:** parameterise the issuer/currency per network (a `TOKENS[network]` map),
keep Devnet self-issued, point mainnet at RLUSD + the partner MXN issuer.

---

## 3. The amendment dependency (the critical path)

The lending stack rests on two amendments whose **mainnet activation is the gating
item**:

| Amendment | What it powers here | Status (verify with `feature`) |
| --------- | ------------------- | ------------------------------ |
| **XLS-65** Single-Asset Vault | the senior tranche / lender pool | **Devnet only** today |
| **XLS-66** Lending Protocol | the broker, cover, leverage cap, advances | **Devnet only** today |
| **XLS-30** AMM | USD↔MXN FX | **Live on mainnet** |
| **XLS-33** MPT | junior tranche + invoice share tokens | **Live on mainnet** |
| Escrow (+ token-enabled escrow) | fractional share collateral | Escrow is mainnet; **verify MPT-in-escrow** |

> Amendment activation moves. Before any mainnet work, run the `feature` method
> against a mainnet node and confirm the exact set that is enabled. Do **not** assume
> the table above is current.

This forces a **phased rollout** (§12): the tokenization + FX + escrow-collateral
pieces can ship on mainnet now; the vault + lending pool either (a) wait for XLS-65/66
to activate on mainnet, (b) run on an XRPL **sidechain** where they are enabled, or
(c) run **off-ledger** in the interim (Postgres-modelled pool) while real cash moves
on mainnet via Payments. The code is already structured so the vault/broker are
isolated behind `services.py` — swapping them for an off-ledger implementation is a
contained change.

---

## 4. Custody & key management (hard blocker)

Today the backend stores account secrets in `XrplWallet.seed` (plaintext, Postgres)
and signs server-side. **This is Devnet-only and must never touch mainnet funds.**

Production needs:

- **No plaintext seeds.** Replace `XrplWallet.seed` with a reference to a key in an
  **HSM / cloud KMS**, or an **MPC / multisig** signing service. Signing happens in a
  hardened signer, never in the web process.
- **Custody model per actor.** Exporters self-custody (or use a regulated custodian);
  the vault/broker/issuer keys are institutional, multi-party controlled.
- **Reserve management.** Every ledger object (each loan, escrow, MPT, trust line)
  costs an **owner reserve** in XRP. Budget and monitor XRP per signing account; the
  origination engine must check reserves before creating objects.
- **Idempotency & replay.** Persist `last_ledger_sequence`, dedupe by tx hash
  (already partly done via `OnChainPayment`), never resubmit blindly.

---

## 5. The default trigger — decentralising the escrow

The fractional-collateral escrow (§5b of [13](13-structured-product.md)) is unlocked
by a **fulfillment the backend holds**. That means *Zetlar* currently decides what
counts as a default — a trusted-party model, fine for a demo, not for a market.

Path to trust-minimised:

- **A default oracle.** Tie the `EscrowFinish` to a verifiable event — buyer
  non-payment past the grace period — attested by an **oracle (XLS-47)** or a neutral
  servicer, rather than a secret only Zetlar holds.
- **Time + condition combos.** Use `FinishAfter` (maturity + grace) so the pool can
  only claim *after* the window, and `CancelAfter` so the exporter reclaims on repay —
  removing Zetlar's discretion to claim early.
- **Notice-of-assignment on-chain.** The buyer remits to a known address; an on-ledger
  payment (or its absence) becomes the objective default signal.

---

## 6. Investor gating — the junior tranche is a security

The junior MPT is a **first-loss, levered equity claim** — in most jurisdictions a
**security**. It cannot be freely transferable to anyone.

- **Permissioned holders.** Gate who can hold the junior (and senior) tranche using
  **XLS-70 Credentials + Permissioned Domains / Deposit-Auth**: only wallets carrying
  an accredited/qualified-investor credential from a regulated issuer can receive the
  token. The MPT is created with `TF_MPT_REQUIRE_AUTH` so the issuer authorises each
  holder.
- **Regulated KYC issuer.** The credential issuer in `issue_credential` must be a real
  KYC/KYB provider, not our demo issuer. The on-chain credential becomes the
  enforceable allow-list.
- **Transfer controls.** `TF_MPT_CAN_TRANSFER` stays, but secondary transfers route
  only between credentialed wallets (enforced by the permissioned domain).

---

## 7. Underwriting — real data behind the score

The risk engine (`apps/risk`) is production-shaped but its feeds are stubs. Before
real capital:

- **CFDI / SAT** validation against the live SAT service (the connector already has
  a `live` mode + SAT metadata fields).
- **Buyer credit** from a real bureau (D&B / Experian) instead of the stub.
- **Sanctions** screening against live OFAC/EU/UN lists.
- The scorecard's output (advance rate, PD, implied APR) then drives the pool's
  `advance_rate` and the per-name first-loss with defensible numbers.

---

## 8. Legal & structuring (off-chain, non-optional)

The on-chain waterfall must mirror a real legal one:

- **True-sale assignment** of each receivable (notified factoring) so the pool, not
  the exporter's estate, owns the cash flow.
- **Bankruptcy-remote SPV / orphan vehicle** holding the book; the senior/junior MPTs
  are claims on the SPV.
- **Risk retention.** The junior tranche + the exporter holdback satisfy "skin in the
  game" (the EU/US 5% retention spirit) — the fractional retained shares make this
  explicit and on-ledger.
- **Securities compliance** for the tranche tokens (Reg D/Reg S or local equivalent),
  servicer + administration agreements, audited reporting.

The point of the on-chain design: every legal layer has a **mirror ledger object**
(SPV book → vault; first loss → cover/junior MPT; retention → escrowed shares), so the
legal waterfall and the technical waterfall are the same waterfall.

---

## 9. Operating the engine as infrastructure

- **Scheduler.** `run_engine` becomes a cron/Celery job ("many times a day, every
  day"), with the **positive-carry guard as a hard gate** (refuse to lever a
  negative-carry book) and **concentration + leverage caps** enforced per batch.
- **Tail monitoring.** Publish per-cycle **CVaR** (not VaR), junior wipeout
  probability, and senior impairment probability continuously; alert when the tail
  breaches a board-set limit. Size the junior to the tail, per the simulation.
- **Reconciliation.** A job that reconciles Postgres business state against the
  ledger (vault TVL, cover, outstanding loans, escrows) and flags drift.
- **Partial-failure handling.** The finance/settle/tokenize flows already check
  `validated` + `tesSUCCESS` and fail closed; extend with retry + compensation.

---

## 10. Security checklist (carry over from the PoC)

- Plaintext seeds removed (§4) — the single biggest item.
- Overpayment buffer on loan repayment + `TF_LOAN_OVER_PAYMENT` (already done).
- `cancel_after` ≥ ~60s on escrows (already floored) — in prod = maturity.
- Escrow fulfillment never serialized (already excluded from the API).
- Rate-limit / backoff on submission (already in faucet + submit paths).
- Full `security-review` of the diff before any mainnet key signs.

---

## 11. Phased rollout

| Phase | Scope | Gating item |
| ----- | ----- | ----------- |
| **0 · Devnet PoC** *(done)* | Full stack on Devnet, both demos green | — |
| **1 · Mainnet settlement rail** | RLUSD payments + real USD/MXN AMM + MPT invoice tokenization + escrow collateral; vault/broker modelled off-ledger | RLUSD + MXN issuer + custody (§2,§4) |
| **2 · Full on-chain lending** | Move the vault + broker + leverage cap on-ledger | XLS-65/66 on mainnet **or** sidechain (§3) |
| **3 · Regulated product** | Permissioned investor onboarding, regulated KYC issuer, SPV + securities wrapper, audited reporting | Legal + compliance (§6,§8) |

---

## 12. One-line summary

> The rails are real and proven on Devnet. To make it a product on chain: swap to
> **RLUSD + a regulated MXN**, **remove server-side keys** for HSM/MPC custody,
> **decentralise the default trigger**, **gate the tranche tokens to credentialed
> investors**, wire **real underwriting data**, wrap it in a **true-sale SPV**, and
> ship in phases — settlement + tokenization first (mainnet today), full on-chain
> lending when **XLS-65/66** activate on mainnet.
