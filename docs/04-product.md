# 04 · Product

Two directions that fit XRPL's native primitives and Ripple's narrative. Both are
buildable on this scaffold. Pick one and cut scope hard.

## Direction A — Invoice financing

**Problem:** SMEs wait 30–90 days to get paid. Financiers will advance cash
against unpaid invoices but the process is slow, opaque, and paperwork-heavy.

**On XRPL:**
- Invoice (amount, debtor, due date, status) lives in Postgres — `apps/invoices/`.
- A financier funds the SME early in **RLUSD** (instant settlement).
- The debtor's repayment is locked in a **native Escrow** that releases to the
  financier on the due date (`FinishAfter`) — transparent, automatic, no custodian.

**Maps to:** `Invoice` model + `EscrowCreate`/`EscrowFinish` + RLUSD payments.

```mermaid
sequenceDiagram
    participant SME
    participant App
    participant Financier
    participant XRPL
    SME->>App: Upload invoice (Postgres)
    Financier->>XRPL: Advance 90% in RLUSD → SME
    Note over XRPL: Debtor repayment locked in Escrow
    XRPL-->>Financier: Escrow releases on due date
```

## Direction B — Payment provider / cross-border settlement

**Problem:** Cross-border B2B payments via SWIFT take days, cost a lot, and are
opaque. 

**On XRPL:**
- Accept a payment, settle in seconds in **RLUSD** (or via cross-currency path
  payments using the built-in DEX — pay in one currency, recipient gets another).
- Show the **fee + finality contrast vs SWIFT** live in the demo (seconds &
  fractions of a cent vs days & %s).

**Maps to:** `Payment` (with paths) + RLUSD + the DEX. Mostly already wired in
`apps/xrpl_gateway/`.

## Recommended MVP scope (build this, not more)

A hackathon win is **one flow, end-to-end, demoed live on Testnet** — not breadth.

- [ ] One core entity (invoice **or** payment) with create + list (already scaffolded).
- [ ] Funded Testnet wallets for the 2–3 actors in your story (already scaffolded).
- [ ] The one settlement action: RLUSD payment **or** escrow create→release.
- [ ] A clean UI showing balances update + an explorer link proving it's real on-chain.
- [ ] A 2-minute scripted demo (below). 

Explicitly **out of scope** for the weekend: real KYC, multi-currency edge cases,
on-chain smart contracts, mainnet, auth/multi-tenant. Note them as "next steps"
in the pitch instead.

## Demo script (2 minutes)

1. **Hook (15s):** the problem in one sentence + the cost of the status quo
   (e.g. "SMEs lose €X to 60-day payment terms").
2. **Show state (20s):** the invoice/payment in the UI — this is normal business
   software, in Postgres.
3. **Settle live (40s):** trigger the RLUSD payment / escrow. Balances update in
   seconds.
4. **Prove it (20s):** click the explorer link — it's real, validated, on XRPL,
   for a fraction of a cent.
5. **Close (25s):** why XRPL (speed, cost, RLUSD, escrow vs custodian) + the
   one-line vision.

## Pitch angles that land at a Ripple event

- **RLUSD-denominated** — stable value, Ripple-native, no volatility objection.
- **Settlement on XRPL, logic off-chain** — fast, auditable, no smart-contract
  risk. (Have this answer ready; a judge will ask.)
- **Seconds & sub-cent fees vs SWIFT days & %s** — quantify it on screen.
- **Escrow replaces an escrow agent** — trust-minimized, automatic release.
- **Non-custodial path via Xaman** — name it as the production direction even if
  the demo is custodial.
