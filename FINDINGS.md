# FINDINGS.md — what's real on XRPL DevNet, and where we stub

**Project:** zetlar — an underwriting engine for Mexican export receivables that
funds and trades its paper on XRPL's lending protocol, with an autonomous agent
executing underwriting-driven rules.

**Challenge:** SwissHacks 2026 — Ripple. Built on the existing "Float" XRPL stack
(Django 5 + DRF + `xrpl-py`, React/Vite + `xrpl.js`).

This document is the honest map: what is genuinely live on-chain, what is stubbed
behind a clean adapter, the lending-protocol risk model we underwrite against,
and exactly which endpoints to swap to go to production. **Build to this reality,
not the spec's ideal.**

---

## 1. Network reality

| Thing | Status |
| ----- | ------ |
| XLS-65 **Single-Asset Vault** | **DevNet only** (not Testnet, not Mainnet) |
| XLS-66 **Lending Protocol** | **DevNet only** |
| XLS-30 **AMM** (FX) | Live on DevNet (also Testnet/Mainnet) |
| XLS-33 **Multi-Purpose Tokens** | Live on DevNet (also Testnet/Mainnet) |
| XLS-70 **Credentials** | Live on DevNet |
| RLUSD | Real on Testnet/Mainnet — **not** on DevNet, so we **simulate it** |

Because the vault + lending primitives are **DevNet-exclusive**, the whole product
runs on **DevNet**, and RLUSD is stood in by a self-issued 3-char **`USD`** token
(MXN likewise by **`MXN`**). On Mainnet, `USD` → RLUSD and `MXN` → a regulated MXN
stablecoin.

```
JSON-RPC : https://s.devnet.rippletest.net:51234
WebSocket: wss://s.devnet.rippletest.net:51233
Faucet   : built into xrpl-py generate_faucet_wallet() (rate-limited; we back off)
Explorer : https://devnet.xrpl.org/
RLUSD    : https://tryrlusd.com  (Testnet/Mainnet only — N/A on DevNet)
```

Config lives in `backend/config/settings.py` (`XRPL_*`).

---

## 2. SDK reality — `xrpl-py` v5.0.0

We confirmed against the **installed** library (not the docs) that every primitive
we need is supported. The backend is the only thing that signs — all calls go
through `backend/apps/xrpl_gateway/services.py`.

| Capability | Transaction types used | Verified |
| ---------- | ---------------------- | -------- |
| Payments + issued tokens | `Payment`, `TrustSet`, `AccountSet` | ✅ |
| FX (AMM) | `AMMCreate`, cross-currency `Payment` (partial) | ✅ |
| Vault (XLS-65) | `VaultCreate`, `VaultDeposit`, `VaultWithdraw` | ✅ |
| Lending (XLS-66) | `LoanBrokerSet`, `LoanBrokerCoverDeposit`, `LoanSet` (two-party co-signed via `sign_loan_set_by_counterparty`), `LoanPay`, `LoanManage` | ✅ |
| Tokenized receivable (XLS-33) | `MPTokenIssuanceCreate` (id read from `meta.mpt_issuance_id`) | ✅ |
| On-chain KYC (XLS-70) | `CredentialCreate`, `CredentialAccept` + read | ✅ |

Frontend uses `xrpl.js` v5 **read-only** (explorer links, balances). No SDK
fallbacks were required — the lending tx types are real in v5.0.0.

---

## 3. What's LIVE on-chain vs STUBBED

**LIVE on DevNet (real signed transactions, real ledger objects, real hashes):**

- The vault, loan broker + first-loss cover, loan origination, repayment, FX
  swaps, MPToken minting, and credentials — all in
  `backend/apps/xrpl_gateway/services.py`.
- The **end-to-end money flow**: `POST /api/invoices/<id>/finance/` originates an
  XLS-66 loan from the XLS-65 vault, disburses USD to the exporter, optionally
  swaps USD→MXN through the AMM; `POST /api/invoices/<id>/settle/` repays the loan
  → principal + interest back to the vault (lender yield). Now factored into
  `backend/apps/invoices/financing.py` so the **agent funds through the identical
  path**.
- **Real SAT/CFDI validation**: `backend/apps/risk/sat_cfdi.py` calls Mexico's
  public SAT service (`https://consultaqr.facturaelectronica.sat.gob.mx/
  ConsultaCFDIService.svc`) for Vigente/Cancelado + EFOS, with an 8s timeout and
  graceful fallback. This is a genuine external integration, not a mock.

**STUBBED behind clean adapters** (deterministic mock data, marked `_source:
"stub"`, surfaced as "Demo data" in the UI):

| Feed | Adapter | To go live, swap for |
| ---- | ------- | -------------------- |
| Buyer credit bureau | `apps/risk/connectors.fetch_buyer_credit()` | D&B / Experian / Creditsafe API |
| Seller CFDI history (dilution, tenure, concentration) | `connectors._stub_seller_history()` | Aggregated CFDI feed / accounting integration |
| RUG unpledged check | folded into the CFDI stub | RUG (Registro Único de Garantías Mobiliarias) lookup |
| Sanctions screening | `connectors.screen_sanctions()` | OFAC / EU / UN list provider |
| Macro / tariff / FX vol | `connectors.fetch_macro()` | Trade-policy + FX data feeds |
| Fiat banking rails (vIBAN, FX ramp, payout) | `backend/fiat_orchestration/providers/*` | A licensed partner (AMINA / BaaS / EMI) |

The honesty rule holds in code and UI: anything stubbed is labelled, and nothing
here is presented as Mainnet/production.

---

## 4. The lending-protocol risk model (what we underwrite against)

This is the crux — it determines *what the risk actually is*.

**XLS-65 vault**: depositors pool one asset (our `USD`) and receive **MPT shares**.
Share value floats as `(AssetsTotal − LossUnrealized) / SharesTotal`, so the
instant a loan is impaired or defaulted, **every depositor's shares mark down** —
losses are mutualized across the pool automatically. Withdrawals are
liquidity-gated: if capital is out on loans, you can't redeem more than
`AssetsAvailable`.

**XLS-66 lending**: loans are **uncollateralized**, **fixed-term**, and — critically —
**underwritten off-chain**. The spec states plainly that the protocol "relies on
off-chain underwriting and risk management to assess the creditworthiness of the
borrowers." The chain enforces *nothing* about credit quality.

**The default waterfall** (when the broker calls `LoanManage` with `tfLoanDefault`):

```
DefaultAmount  = TotalValueOutstanding − ManagementFeeOutstanding   (principal + interest owed to the vault)
MinimumCover   = DebtTotal × CoverRateMinimum
DefaultCovered = min( MinimumCover × CoverRateLiquidation , DefaultAmount , CoverAvailable )
VaultLoss      = DefaultAmount − DefaultCovered      ← absorbed by the depositors (lenders)
```

Spec worked example: `DebtTotal=1090`, `CoverRateMinimum=10%`,
`CoverRateLiquidation=10%`, `CoverAvailable=1000` →
`DefaultCovered = min(1090×10%×10%, 1090, 1000) = 10.9`, `VaultLoss = 1079.1`.
Even with 1,000 of first-loss capital sitting right there, a single default only
liquidates ~1% of the debt. **The depositors eat ~99%.**

### The three hard truths this implies

1. **The protocol provides almost no credit protection.** First-loss capital is a
   thin, per-event-capped buffer — not a backstop. The vault (the lenders) carries
   essentially all the credit risk.
2. **Therefore the underwriting gate is the entire edge.** zetlar's risk score is
   the only thing standing between lenders and loss. We price the spread as *the
   value of knowing something the market doesn't* (CFDI/SAT/RUG + buyer
   confirmation), never as free arbitrage.
3. **"How likely is what" = `default_probability`.** With no collateral to recover,
   expected loss per invoice ≈ `default_probability × (1 − recovery)`, where
   recovery ≈ the thin first-loss slice. The agent funds only when the priced fee
   clears `pool_cost + expected_loss` (see §6).

**Demo tuning:** we set the broker to `cover_rate_minimum = 5%` and
`cover_rate_liquidation = 100%` (in `services.create_loan_broker`) so the
first-loss tranche *visibly* absorbs ~5% of a defaulted loan on stage, instead of
the spec-default sliver. `services.loan_default()` triggers it for the
demonstration. The honest framing is unchanged: protection is thin; underwriting
carries the risk.

---

## 5. Tokenizing the receivable (design choice)

Once an invoice clears the underwriting gate, zetlar mints **one XLS-33 MPToken
issuance per receivable** (`services.mint_receivable_token`, called from
`financing.tokenize_receivable`) — the "paper" the marketplace funds. Metadata
encodes the invoice reference + risk band so the asset is self-describing on the
explorer. The MPTokenIssuanceID is stored on the invoice (`receivable_mpt_id`).

**Robustness:** minting is best-effort and behind a clean call. If it ever fails,
the XLS-66 `Loan` object is the fallback representation and **financing proceeds
regardless** — the core demo never breaks.

---

## 6. The autonomous agent (Ripple's "Agent" pillar)

`backend/apps/agent/` — a real polling daemon (`python manage.py run_agent`) that
executes *our underwriting rules*, not blind arbitrage. For each DRAFT invoice it:

1. underwrites it and acts **only on an APPROVE**;
2. enforces **institutional guardrails** — on-chain **KYC** (XLS-70 credential
   present = "compliant capital"), pool **liquidity**, **per-invoice + per-cycle
   spending limits** (a hard kill-switch + caps over an autonomous actor);
3. funds **only if the risk-adjusted spread clears the cost of capital**:
   `net_spread = implied_apr − pool_cost_apr − expected_loss_apr` must be > 0, so
   it **never buys cheap paper that's cheap because it's bad**;
4. originates the advance through the same on-chain path a human click uses.

Every consideration writes an **`AgentDecision`** (audit trail) with a
plain-English rationale and the on-chain tx hashes — explainable on screen and
auditable after the fact. `x402` agent-to-agent settlement is noted as a *to go
live* item, not implemented.

---

## 7. Three-Ripple-primitive mapping

| Ripple pillar | zetlar implementation |
| ------------- | --------------------- |
| **Payments & FX** | XRP + self-issued `USD`/`MXN` tokens; **XLS-30 AMM** for atomic USD↔MXN FX (~0.5% vs a bank's ~3%) |
| **Credit & Lending** | **XLS-65 vault** = lender pool; **XLS-66 broker/loans** originate each advance with first-loss cover; receivable tokenized as **XLS-33 MPToken** |
| **Agent Financial Infrastructure** | autonomous `run_agent` daemon with spending-limit / compliance / audit guardrails + **XLS-70 Credentials** for compliant-capital checks |

---

## 8. Exactly what to swap to go to production (Mainnet)

- `USD` → **RLUSD**; `MXN` → a regulated MXN stablecoin (update `XRPL_*` settings).
- Point `XRPL_JSON_RPC_URL` / `XRPL_WS_URL` at Mainnet **once XLS-65/66 ship there**
  (DevNet-only today).
- Replace the stubbed adapters in `apps/risk/connectors.py` with real bureau /
  RUG / OFAC / macro providers (interfaces already in place).
- Wire `fiat_orchestration/providers/*` to a licensed banking partner (vIBAN, FX
  ramp, local payout).
- Custody: stop storing seeds in the DB (`XrplWallet.seed`) — move to a KMS/HSM or
  non-custodial signing (see `docs/07-security.md`).
- Add **x402** for agent-to-agent regulated settlement / delegation.

---

## 9. Where we time-boxed / stubbed (summary)

- **Stubbed:** buyer credit, RUG, sanctions, macro feeds, fiat banking partners.
- **Simulated:** RLUSD (`USD` token) + MXN stablecoin (DevNet has no RLUSD).
- **Time-boxed reach layer:** XLS-33 receivable minting (best-effort, falls back to
  the loan object); `LoanManage` default demonstration. Neither can break the
  payments + underwriting spine, which is the bulletproof core.
