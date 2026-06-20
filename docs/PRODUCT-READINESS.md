# zetlar — Product Readiness & Path to Mainnet

CFDI-underwritten invoice financing for the US–Mexico corridor, settled on XRPL.

This document is the honest map of **what is real today** vs. **what production
requires** — the "path to Mainnet" the Ripple case asks every team to show.

---

## 1. What works today (Devnet, real on-chain)

The whole protocol runs live on XRPL Devnet — these are real transactions, not mocks:

| Capability | XRPL amendment | Status |
|------------|----------------|--------|
| Lender liquidity vault | **XLS-65 Single-Asset Vault** | ✅ live — TVL deposited by 2 lenders |
| Tranched lending + first-loss cover | **XLS-66 Lending Protocol** | ✅ live — loan broker + cover deposit |
| USD/MXN settlement FX | **XLS-30 AMM** | ✅ live — deep pool, ~0.5% fee |
| Tokenized receivable | **XLS-33 MPToken** | ✅ minted per advance |
| Exporter KYC | **XLS-70 Credentials** | ✅ issued + accepted on-chain |
| Autonomous funding agent | XLS-66 `LoanSet`, within guardrails | ✅ funds APPROVE paper, blocks on caps/liquidity, full audit trail |

**Underwriting engine** (CFDI/SAT + buyer-anchored risk scorecard) is built and
drives the advance rate the chain funds. The agent acts only on its score.

Run it: `python manage.py seed_demo --reset` then `python manage.py demo`.

---

## 2. Known constraints (and why our choices are correct)

- **Devnet vs. RLUSD.** XLS-65/66 are **Devnet-only**; RLUSD is **Testnet/Mainnet-only**.
  You cannot have both real lending *and* real RLUSD on one network today. We use
  self-issued `USD`/`MXN` IOUs on Devnet as RLUSD / MXNB stand-ins — the correct call
  for demonstrating the lending protocol. On Mainnet these become RLUSD + a regulated
  MXN stablecoin (e.g. MXNB), no architecture change.
- **Off-chain underwriting.** Risk scoring stays off-chain (it needs CFDI/SAT data and
  buyer history). The chain runs the money and the loss waterfall. This is deliberate:
  institutions want deterministic, auditable underwriting, not on-chain model inference.

---

## 3. What production in Mexico requires (the gap)

Ordered by what gates a real launch. Most of this is the *trust spine*, not polish.

### Tier 0 — Cannot onboard/pay a real user without these
- **Real identity + sessions.** Replace mock auth with real authN (Supabase/Clerk),
  httpOnly-cookie sessions, refresh survival.
- **Server-enforced tenant isolation.** Today scoping is by a client-supplied
  `?creditor=` param under `AllowAny`. Production must scope by the authenticated
  identity, server-side — never trust the client.
- **Live CFDI/SAT validation.** Wire a PAC (Proveedor Autorizado de Certificación) or
  SAT's público *consulta* service: real CFDI 4.0 validation, Complemento de Pago,
  cancellation handling. This is the moat — it must be real.
- **Fiat payout rail (SPEI).** Exporters receive MXN to their CLABE via SPEI through a
  banking/aggregator partner (AMINA for IBAN, Bitso for the crypto↔MXN ramp). On-chain
  is the capital rail; the exporter-facing payout is fiat.

### Tier 1 — Legal to operate as a Mexican lender
- **SOFOM ENR** entity, CONDUSEF registration.
- **AML/PLD** (Ley Antilavado): KYC/KYB onboarding, beneficial ownership, UIF reporting.
- **CONDUSEF transparency**: disclose the **CAT (Costo Anual Total)** on the credit
  product (today the fee is a hardcoded 3%).
- **e-signature** (NOM-151 / e.firma) for binding factoring contracts.
- **LFPDPPP**: aviso de privacidad + consent.

### Tier 2 — Product maturity
- Router + URL deep-linking; TanStack Query cache; error boundaries + Sentry; frontend
  tests; `es-MX` locale + admin i18n; mobile/PWA + WhatsApp notifications; analytics.

---

## 4. Phased plan

| Phase | Scope | XRPL |
|-------|-------|------|
| **0 — Underwriting engine** ✅ | CFDI validation + risk scorecard | off-chain |
| **1 — Fiat MVP** | First-loss equity + small senior facility; real MX→US invoices; SPEI payout; 2–3× leverage; manual ops. Prove realized defaults ≈ 1%. | settlement optional |
| **2 — Rails** | Settle in RLUSD/MXNB; tokenize invoices (MPToken) | Testnet → Mainnet |
| **3 — On-chain pool** | XLS-66 tranching at Mainnet; institutional senior capital; scale leverage toward 5× as the buffer compounds | Mainnet |

---

## 5. One-line summary

The XRPL integration is **real and correct today** (all three Ripple pillars, live on
Devnet, agent-executed on-chain). The path to Mainnet is not a technical rewrite — it's
the **trust spine**: real identity, server-enforced tenancy, live CFDI underwriting, a
SPEI payout rail, and the SOFOM/AML/CONDUSEF compliance surface.
