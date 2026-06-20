# 04 · Product

**Float** — invoice financing for Mexican exporters selling to US buyers, built on
XRPL **Devnet**. This is what we shipped; the candidate directions that led here
live in [09-strategy-and-ideas.md](09-strategy-and-ideas.md).

## The problem

A Mexican exporter ships avocados to a US grocer on 30–90 day terms. The cash is
locked up until the buyer pays, and when it finally lands, converting USD→MXN
through a bank costs ~3% on the FX. Float fronts 95% of the invoice today and gives
the exporter the choice of dollars or pesos at near-mid-market FX — all settled
on-chain in seconds.

## What it does (the built flow)

The invoice (amount, buyer, due date, status) lives in Postgres —
`apps/invoices/`. The money moves on XRPL through a real DeFi stack:

- **Two self-issued tokens** — `USD` (a stand-in for RLUSD, which isn't on Devnet)
  and `MXN`, both 3-char codes.
- **AMM (XLS-30)** — an on-chain USD↔MXN FX pool, seeded deep, ~0.5% pool fee vs a
  bank's ~3%.
- **XLS-65 Single-Asset Vault** — the lender liquidity pool (holds USD); lenders
  deposit and earn yield.
- **XLS-66 Lending Protocol** — a loan broker on the vault, backed by first-loss
  cover capital, that originates each invoice advance as a loan.

**Finance** (`POST /api/invoices/<id>/finance/`): a two-party-signed `LoanSet`
disburses 95% of face value from the vault to the exporter in USD. If the exporter
chose MXN, an atomic cross-currency payment converts USD→MXN through the AMM in the
same flow.

**Settle** (`POST /api/invoices/<id>/settle/`): the US buyer pays the invoice; the
exporter repays the loan (`LoanPay`); principal + interest flow back into the vault
— i.e. yield to the lenders. Capital recycles.

```mermaid
sequenceDiagram
    participant Exporter
    participant Float
    participant Vault as XLS-65 Vault
    participant AMM
    participant Buyer
    Exporter->>Float: Submit invoice (Postgres) · pick USD or MXN
    Float->>Vault: XLS-66 LoanSet — advance 95% in USD → Exporter
    opt payout in pesos
        Float->>AMM: Cross-currency USD→MXN (atomic)
    end
    Buyer->>Exporter: Pays invoice at maturity (USD)
    Exporter->>Vault: LoanPay — principal + interest
    Note over Vault: Lenders earn yield; capital recycles
```

## Personas (seeded by `seed_demo`)

- **Exporter:** *Aguacates de Michoacán SA* — the Mexican SME being financed.
- **Buyers (debtors):** *Walmart Inc.* and *Kroger Co.* — the US importers who pay
  at maturity.
- **Lenders:** *Anchor Yield Fund* (250k USD) and *Sierra Capital Partners*
  (150k USD) — capital providers in the vault, earning short-duration yield.
- Behind them: an **issuer** (mints USD/MXN), a **market maker** (seeds the AMM),
  and a **broker** (owns the vault + loan broker, posts 50k USD first-loss cover).

## The UI (two tabs)

- **Get paid** (exporter) — KPIs (outstanding, available today, live USD→MXN
  rate), the invoice list, a new-invoice dialog with a USD/MXN payout chooser, and
  an FX widget. Each financed/settled invoice shows on-chain proof: the XLS-66
  loan, the AMM FX leg (with "vs. a bank" savings), and the settlement repayment —
  every step linking to the transaction on the explorer.
- **Capital & rails** (lender) — pool TVL / utilization / yield, first-loss cover,
  the lender list, and the live XLS-65 vault / XLS-66 broker / AMM objects with
  explorer links. An "add liquidity" form deposits a new lender into the vault
  on-chain.

## What's a stand-in vs. real (have this answer ready)

- **Real on Devnet, validated end-to-end:** the AMM FX, the XLS-65 vault, the
  XLS-66 loan origination + repayment, every payment.
- **Stand-ins:** `USD` for **RLUSD** (Testnet/Mainnet only) and `MXN` for a
  regulated peso stablecoin. Custody is custodial (backend holds Devnet seeds).
- **Out of scope for the weekend:** real KYC, non-custodial signing (Xaman),
  multi-tenant auth, Mainnet. Note them as "next steps" in the pitch — see also the
  Mainnet roadmap note in [09](09-strategy-and-ideas.md) (XLS-66 is Devnet-only /
  Draft for Mainnet today).

## Demo script (2 minutes)

1. **Hook (15s):** the problem in one sentence + the cost of the status quo
   (avocado exporter waits 60 days, then loses ~3% on FX converting to pesos).
2. **Show state (20s):** the exporter's invoices in the **Get paid** tab — normal
   business software, in Postgres. Pick the MXN-payout invoice.
3. **Finance live (40s):** click *Get paid today*. The XLS-66 loan disburses 95%
   from the lender vault and the AMM converts USD→MXN in one flow — the proof boxes
   show the loan, the FX leg, and "+X MXN vs. a bank".
4. **Prove it (20s):** click *View on XRPL* — real, validated, on Devnet. Flip to
   **Capital & rails** to show the vault/broker/AMM objects on the explorer.
5. **Close (25s):** click *Buyer settles invoice* → loan repaid, lenders earn
   yield, capital recycles. Why XRPL (vault + lending + FX, all on-rail) + the
   one-line vision.

## Pitch angles that land at a Ripple event

- **Native lending, not just payments** — the advance is a real XLS-66 loan from an
  XLS-65 vault, with first-loss cover. (Have the "why chain?" answer ready.)
- **On-chain FX beats the bank** — ~0.5% AMM pool fee vs ~3% bank spread, shown
  live as "+X MXN vs. a bank" on every peso payout.
- **Capital recycles with yield** — buyer repayment returns principal + interest to
  the vault; lenders earn short-duration yield. Show TVL tick up.
- **RLUSD on the Mainnet path** — `USD` is the Devnet stand-in; on Mainnet it maps
  to RLUSD (and MXN to a regulated peso stablecoin) as XLS-65/66 land there.
- **Non-custodial path via Xaman** — name it as the production direction even if the
  demo is custodial.
