# 12 · Product Spec — from guardrails to product

The on-chain rails (vault, lending, FX, settlement, KYC credential, risk scoring)
exist. This doc specifies the **product around them**: the exporter's journey from
signup to first financing, how we **collect** at maturity, the pricing/risk model,
the regulatory/partner plan, and how we win against Mundi.

> Status legend used throughout: 🟢 **built** · 🟡 **partial** · 🔴 **gap** · 🧪 **mock for demo**

---

## 1. One-liner & actors

**Float** gives a Mexican exporter the cash from a US-buyer invoice in minutes
instead of 30–90 days — advance funded by an on-chain capital pool, FX done on
XRPL, and **collected through an account Float controls** so repayment isn't left
to trust.

| Actor | Role | Why they're here |
| --- | --- | --- |
| **Exporter** (customer) | Mexican SME, sells to US buyers | Trapped cash; wants 95% now |
| **Buyer** (debtor) | US importer | Pays the invoice at maturity — into **our** virtual account |
| **Capital / Lenders** (supply) | Funds, family offices, yield-seekers | Deposit into the XLS-65 vault, earn short-duration yield |
| **Float** | Originate, underwrite, price, collect, bear first loss | Runs the protocol + the book |
| **Partners** | BaaS/EMI, MX ITF/SOFIPO, on/off-ramp, credit insurer, data | The licensed fiat + compliance layer |

The key mental model: **Float is a two-sided network** (exporters ↔ capital), not a
balance-sheet lender. That is the entire structural advantage (§7).

---

## 2. The customer journey (signup → first financing → collection)

Each stage: what the **exporter sees** · what **Float does** · the **on-chain** leg ·
the **fiat** leg · status.

### Stage 0 — Sign up  🔴
Exporter: email, company, RFC (tax ID), creates an account. · Float: create
tenant + a custodial XRPL wallet behind the scenes. · No on-chain yet. · No fiat.

### Stage 1 — KYB / KYC + payout bank  🟡 (credential 🟢, flow 🔴)
Exporter: business verification (RFC validated vs SAT), beneficial owners, ID,
sanctions screening; connect payout bank (CLABE for MXN). · Float: run KYB/KYC via
partner; on pass, **issue the on-chain KYC credential (XLS-70)** to the exporter
wallet — a reusable, verifiable attestation. · On-chain: `issue_credential` /
`accept_credential` 🟢. · Fiat: bank-account verification (micro-deposit / partner) 🔴.

### Stage 2 — Submit first invoice  🟢 (data path)
Exporter: import the **CFDI** (Mexico's government e-invoice) — by UUID or upload;
auto-fills amount, buyer (receptor RFC), due date. · Float: **validate the CFDI vs
SAT** (vigente / cancelled / EFOS) — proves the receivable is *real* and not already
voided. · On-chain: none yet. · Fiat: none. · Built in the risk engine
(`import-cfdi`, SAT validation) 🟢.

> Why CFDI-first matters: it's the cheapest fraud control we have. The invoice is
> government-registered; we don't take the exporter's word for it.

### Stage 3 — Underwrite & **the Offer**  🟡 (scoring 🟢, offer UX 🔴)
Float: risk engine scores CFDI validity + buyer credit + exporter history +
concentration + tenor → **decision + custom advance rate + spread/APR**. · Exporter
sees a single clear **offer**: "Advance **92%** = **$92,000** to your account today,
all-in fee **2.5%**; you receive the remaining **$7,500** when Walmart pays on
**Aug 19**." Accept / decline. · The scorecard exists 🟢; the **offer/accept screen
is the missing "aha"** 🔴.

### Stage 4 — Accept & finance  🟡 (on-chain 🟢, collection setup 🔴)
On accept, Float:
1. **Assigns a dedicated virtual collection account** (USD VAN) to this invoice and
   sends the buyer a **notice of assignment** — the invoice's "remit-to" is now
   Float's VAN. 🔴 / 🧪
2. **Originates the advance on-chain**: XLS-66 loan from the vault → AMM USD→MXN →
   payout. 🟢
3. **Off-ramps** the MXN to the exporter's CLABE (SPEI). 🔴 / 🧪
Exporter has spendable pesos in minutes.

### Stage 5 — Track  🟡
Exporter dashboard: invoice = "Financed · awaiting buyer payment," due date, amount
still to be released. Float monitors the VAN.

### Stage 6 — Collect & settle  🟡 (on-chain 🟢, fiat 🧪, holdback 🔴)
Buyer pays the **VAN** at maturity → auto-reconciled to the invoice → **on-ramp**
fiat USD to RLUSD → **repay the XLS-66 loan** (principal + interest → lender yield)
→ **release the holdback** (face − advance − fees) to the exporter's CLABE. On-chain
repayment 🟢; fiat collection + reconciliation + holdback release 🔴 / 🧪.

### Stage 7 — Exceptions  🟡 (cover 🟢, logic 🔴)
Late → late fees, reminders. Dispute → pause, resolve. **Default** → waterfall:
late fees → **first-loss cover** (XLS-66) → credit insurance → recourse to exporter
→ pool loss. Cover capital exists 🟢; the default state machine 🔴.

```mermaid
flowchart LR
  A[Sign up] --> B[KYB/KYC + bank<br/>→ on-chain credential]
  B --> C[Submit CFDI<br/>→ SAT validation]
  C --> D[Underwrite<br/>→ the Offer]
  D -->|accept| E[Assign VAN + notify buyer<br/>+ on-chain advance + FX]
  E --> F[Awaiting buyer]
  F --> G[Buyer pays VAN<br/>→ repay pool + release holdback]
  G --> H[Cycle complete]
```

---

## 3. Collection architecture (the crux)

Getting repaid — not advancing — is the business. Design principles:

1. **Per-invoice virtual accounts.** Each invoice gets its own account number:
   **VAN** (USD, via a US BaaS) for US buyers, **CLABE** (MXN, via SPEI) when the
   invoice is peso-denominated. Money landing in a VAN is *auto-attributed* to the
   invoice → reconciliation is automatic (the single biggest ops cost in factoring).
2. **Notified factoring by default.** Buyer gets a notice of assignment; remit-to
   becomes Float's VAN. This **converts exporter-misdirection risk into buyer-credit
   risk** — the thing we actually underwrite. Offer a **confidential (non-notified)**
   tier at a higher spread for exporters who don't want the buyer to know.
3. **Fiat at the edges, XRPL in the middle.** The VAN is the bridge:
   - *Advance:* vault (RLUSD) → AMM USD→MXN → off-ramp → exporter CLABE.
   - *Collection:* buyer USD → VAN → on-ramp → RLUSD → repay vault.
4. **No open FX book.** The pool is USD-denominated; the buyer pays USD; repayment is
   USD→USD. The only conversion is the **one-time USD→MXN at advance** (atomic on the
   AMM, ~0.5%). Float is a *pass-through* converter, not an FX trader — materially
   less risk than it looks.

```mermaid
sequenceDiagram
  participant Buyer (US)
  participant VAN as Float VAN (USD)
  participant Pool as XLS-65 Vault (RLUSD)
  participant AMM
  participant Exporter (MX, CLABE)
  Note over Pool,Exporter (MX, CLABE): ADVANCE (t0)
  Pool->>AMM: draw 92k loan (XLS-66), swap USD→MXN
  AMM->>Exporter (MX, CLABE): ~92k in MXN (off-ramp / SPEI)
  Note over Buyer (US),Pool: SETTLEMENT (t+60)
  Buyer (US)->>VAN: pays 100k USD (notice of assignment)
  VAN->>Pool: on-ramp → repay loan + interest (lender yield)
  Pool->>Exporter (MX, CLABE): release holdback (face − advance − fees)
```

**Honest constraint:** VANs + the on/off-ramp = regulated money movement. We **rent**
this (BaaS/EMI in the US, ITF/SOFIPO in MX) — we don't build a bank. For the demo we
**mock the fiat legs** (a "buyer pays" action) and keep the on-chain legs real.

---

## 4. Pricing & the custom spread

The exporter's all-in cost has two parts, both set by the risk engine:

- **Advance rate** (how much upfront, 0–95%) — driven by risk score & buyer credit.
- **Discount / spread** (the fee) — time-value × tenor × risk, expressed as an APR.

Float's revenue is three lines: **origination fee** + **credit spread** (advance APR
− lender APR) + **FX margin** (AMM fee captured as LP). Lenders earn the pool APR;
first-loss cover + insurance sit between defaults and lenders.

**Illustrative deal** — $100k invoice, net 60, Grade B, advance 90%, all-in 2.5%:

| | Amount |
| --- | --- |
| Advance to exporter at t0 (in MXN) | $90,000 |
| Buyer pays VAN at t+60 | $100,000 |
| → repay pool: principal + lender yield (~10% APR) | $91,500 |
| → Float gross (origination + spread + FX margin) | ~$1,950 |
| → holdback released to exporter | ~$6,550 |
| **Exporter receives, total** | **$97,500** (= face − 2.5%) |

Per-deal margin is thin (~1–2% of face) but **scales with volume and pooled
capital**, and the FX margin is incremental revenue Mundi gives to a bank.

---

## 5. Risk, recourse & defaults

- **Underwriting inputs:** CFDI validity (SAT) · buyer credit (bureau + payment
  history) · exporter track record · concentration limits · tenor · sanctions.
  Output: approve / review / decline + advance rate + APR. 🟢 (engine built)
- **Recourse to start, non-recourse later.** Begin with *recourse* factoring
  (exporter liable if the buyer doesn't pay) — lowest risk while we lack buyer data.
  Add *non-recourse* (we/insurer bear buyer default) at a higher price once we have
  history + a trade-credit insurer.
- **Default waterfall:** late fees → **first-loss cover** (XLS-66, posted by Float)
  → credit insurance → recourse to exporter → pool loss. Lenders are protected first;
  this is what lets us raise cheap capital.
- **Anti-double-pledge:** register each financed CFDI UUID on-chain so the *same*
  invoice can't be financed twice across financiers (today a real fraud, because
  financiers' books are private). See §7 — this is also a network play.

---

## 6. Regulatory & partner plan

The chain does **not** remove licensing — it's the same lift Mundi did. Plan to
partner, not build:

| Need | Approach |
| --- | --- |
| US collection (VAN, USD) | **BaaS/EMI** partner (e.g. Column / Lead / Increase class) |
| US advance / lending | Bank/lender partner or lending license |
| MX payout + license | **ITF (Ley Fintech)** or **SOFOM/SOFIPO** for lending; SPEI via partner |
| Fiat ↔ RLUSD | Licensed on/off-ramp; on Mainnet, RLUSD (NYDFS, Standard Custody) |
| Stablecoin in MX | ⚠️ Banxico has **not** authorized stablecoin balances → keep the **MX leg fiat** (MXN/SPEI); RLUSD lives in the US/offshore treasury + pool |
| Data | SAT/CFDI 🟢 · credit bureau (Círculo de Crédito / Buró) · OFAC/UN sanctions |
| Default protection | Trade-credit insurer (Allianz Trade / Coface class) |

**Capital side:** start with a **permissioned** vault (KYC'd, accredited lenders) —
permissionless RWA lending invites securities/AML scrutiny we don't want on day one.
Open up later.

---

## 7. Go-to-market vs Mundi

**Mundi is a lender; Float is a network.** Same customer, different machine.

| | Mundi | Float |
| --- | --- | --- |
| Capital | Own balance sheet + bank warehouse lines (capped, expensive) | XLS-65 pool — many suppliers; cheaper, scalable; **syndicate big tickets** |
| FX | Bank spreads 1–4% | On-chain AMM ~0.5%, passed through |
| Opex | Manual ops → deal-size floor | Programmable settlement → **serve smaller tickets profitably** |
| Trust | Private underwriting | CFDI/SAT + reusable on-chain KYC + **anti-double-pledge registry** |
| Lender capital | Opaque fund | Real-time on-chain proof → cheaper to raise |
| Speed | Days | Minutes once approved |

- **Beachhead:** the exporters Mundi *won't* touch — smaller tickets where our
  low-opex + pooled capital is profitable — or one **CFDI-rich agro corridor**
  (avocado / berry exporters: seasonal, predictable, recognizable). Land underserved,
  move up-market.
- **The registry moat:** an on-chain anti-double-pledge registry keyed by CFDI UUID
  is a *neutral* good a single competitor can't build alone — and a way to co-opt
  other financiers into Float's network.
- **Honest gaps vs Mundi:** they're ahead on licenses and buyer-credit data. We
  close those by partnering (BaaS, insurer, bureau) and accumulating buyer payment
  history. Do **not** pretend the chain solves licensing or credit risk.

---

## 8. Build status — guardrails vs product

**Built (guardrails):** XLS-65 vault, XLS-66 lending + first-loss cover, AMM FX,
on-chain advance + settlement, risk scorecard + SAT/CFDI validation, on-chain KYC
credential.

**Gaps (the product):** auth/signup · KYB/KYC wizard + bank connect · the
**offer/accept** screen · **VAN assignment + reconciliation** · fiat on/off-ramp ·
**holdback release** · buyer notice of assignment · default state machine · exporter
dashboard states.

**Demo strategy:** mock the fiat legs (VAN "buyer pays" action, simulated
on/off-ramp), keep every on-chain leg real. The full journey — signup → KYC (real
credential) → CFDI import (real SAT) → offer (real score) → finance (real on-chain)
→ buyer pays (mock) → settle (real) — is then end-to-end demoable.

---

## 9. Open decisions

1. **Recourse vs non-recourse** at launch — *recommend recourse + selective
   non-recourse* once insured.
2. **Notified (default) vs confidential** — *recommend notified default*, confidential
   priced higher.
3. **Permissioned vs permissionless capital** — *recommend permissioned* to start.
4. **Pricing curve** — exact APR-by-grade table (needs a few real buyers to calibrate).
5. **First partners** — which BaaS / ITF / insurer to sign first (gates everything).

## 10. Out of scope (for now)

Secondary market for receivable tokens · multi-corridor (beyond MX→US) · multi-currency
pools · exporter-side accounting integrations. Note as roadmap, not v1.
