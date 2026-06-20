# 10 · Demo & Pitch — Float

The presenter's runbook for **Float**: invoice financing for Mexican exporters
selling to US buyers, settled on the **XRP Ledger (Devnet)**. Pitch + exact click
path + jury Q&A. Read this 2 minutes before going on stage.

> **Product in one line:** *Mexican exporters get paid today — in pesos or
> dollars — against their US invoices, with the advance, the FX, and the lending
> all settled on-chain.*
>
> **Bold = say it out loud / click it.** Maps to the judging rubric:
> 40% business · 30% XRPL-technical · 15% creativity · 10% presentation · 5% design.

---

## 1. Two-minute live demo script (exact click path)

**Prereq (do this before you present):**

```bash
cd backend && .venv/bin/python manage.py seed_demo --reset   # stands up vault + AMM + 2 invoices on Devnet
# backend on :8000, frontend on :5173 — both already running
```

> `--reset` wipes prior demo wallets/invoices and reseeds. Object IDs and tx
> hashes are **new every reseed** — don't memorise them; read them off screen.

**Step 0 — Set the scene** *(tab "Get paid" is the default)*
- **"This is Float. A Mexican avocado exporter, Aguacates de Michoacán, sells to US grocers."**
- Point at the two **draft invoices**: **Aguacates de Michoacán SA → Walmart** (INV-2026-0042, $48,000) and **→ Kroger** (INV-2026-0043, $26,500).
- Point at the stat row: **Outstanding $74,500**, **Available today ~$70,775** (95% advance), **Live USD→MXN ~18** (a real on-chain AMM price), and **"Wait without Float: 30–90 days."**
- Point at the **FX widget**: **Float ~0.5% vs a bank's ~3%** — **"on this trade the exporter keeps about +21,600 MXN that a bank would have taken."**

**Step 1 — The one click that matters** *(the MXN invoice)*
- **Click "Get paid today" on INV-2026-0042 ($48,000, paid in pesos).**
- It takes **~13 seconds** — two real Devnet transactions land. *(While it runs:* "One button originates a loan from the lender pool and does the FX, atomically, on-chain.")
- When it flips to **Financed**, call out:
  - The exporter receives **~813,000 MXN** in their wallet.
  - The **Advance · XLS-66 loan** proof box (principal **$45,600** disbursed from the vault).
  - The **On-chain FX · USD→MXN (AMM)** proof box — **"+~24,000 MXN versus a bank,"** the effective rate vs the bank rate.
  - **Two clickable Devnet explorer links** — **"these are real, validated transactions, not a mock."** Click one to show the ledger.

**Step 2 — The capital side** *(switch to tab "Capital & rails")*
- **"Here's the institutional side — where the money comes from."**
- Point at: **pool TVL ~$400,000**, **first-loss cover $50,000**, and **utilization** (now non-zero, since you just drew the advance).
- Point at the three live on-chain objects, **each with its own explorer link**: the **XLS-65 vault**, the **XLS-66 loan broker**, and the **USD/MXN AMM**.
- Point at the **lenders**: Anchor Yield Fund ($250k) and Sierra Capital Partners ($150k).

**Step 3 — Close the loop** *(buyer pays at maturity)*
- **Click "Buyer settles invoice"** on the financed invoice.
- The **loan is repaid** (principal + interest) and **pool TVL ticks up — that's lender yield.** The card reads **"Cycle complete."**

**One-line close:**
> **"Exporter paid in pesos in seconds, lenders earned yield, and every step is verifiable on-chain."**

---

## 2. Pitch narrative (~250 words)

**The problem.** Mexico is the **United States' #1 trading partner** — roughly
**$506B of exports a year**. But the exporters behind that number get squeezed
twice. First, US buyers pay on **30–90 day terms**, so a profitable shipment
becomes a cash-flow hole that throttles payroll and the next harvest. Second,
when the dollars finally arrive, the exporter loses **1–4% converting USD→MXN**
through their bank's FX spread. Trade finance exists, but it's slow, paper-heavy,
bank-siloed, and the same invoice can quietly be pledged to two lenders at once.

**The solution — Float.** Upload a US export invoice and get a **95% advance
today**, disbursed on-chain. Take it in **dollars, or in pesos** — in which case
we do the **FX on-chain through an AMM at ~0.5%**, not the bank's ~3%. When the
buyer pays at maturity, the loan repays automatically and **lenders earn yield**.

**Why XRPL, why now.** The pieces that make this an institutional product — not a
toy — **just went live on Devnet**: the **XLS-65 Single-Asset Vault** (the lender
pool), the **XLS-66 Lending Protocol** (the loan broker + first-loss cover), and
the native **AMM** (the FX). Settlement is **~3–5 seconds, sub-cent fees** — the
economics simply don't work on a SWIFT-plus-nostro stack.

**Business model.** We earn an **origination fee** on each advance plus the
**spread** between the yield the vault pays lenders and the all-in cost the
exporter pays. Volume scales with corridor trade, not headcount.

---

## 3. Honest moat & "why chain?" framing

**Be candid — judges reward it.** Two things are true at once:

**The chain is a real edge, not decoration.**
- **Atomic FX in the same flow** — advance and USD→MXN conversion settle together; no T+2, no slippage window, no separate FX desk.
- **No nostro pre-funding** — we don't park idle cash in correspondent accounts to make a corridor work; the vault is the liquidity.
- **A neutral shared ledger** — an invoice financed on-chain can't be silently **double-pledged** to a second lender. That fraud has blown up real factoring lenders; a public ledger structurally prevents it.

**But the durable moat is not the chain.** Anyone can deploy a vault. The
defensible assets are **underwriting data** (who actually pays, and how late) and
**distribution** (the exporters and the buyer relationships). The ledger is the
rail; the moat is the book.

**What's roadmap, say so.** **XLS-66 is Devnet-only and Draft for Mainnet.** We
present it as the path, not a shipped Mainnet product — and we pair it with
**RLUSD** (live on Mainnet/Testnet) as the settlement asset when the lending
amendment lands.

**Competition is real.** **Mundi** already does Mexican-exporter→US factoring
**without crypto** and is growing. Our wedge against them is the cost/speed of
on-chain FX + settlement and the anti-double-pledge guarantee — **not** "we're
blockchain."

---

## 4. Judge FAQ

**Q: Why blockchain and not just Postgres?**
Postgres holds our business state — and it does in this build. The chain earns
its place where a *shared, neutral* ledger beats a private database: **atomic
USD→MXN FX with no pre-funded nostro**, instant final settlement, and a record
multiple lenders can trust so the **same invoice can't be pledged twice**. That
last one is a real fraud vector in factoring; a private DB can't prevent a
*counterparty's* double-pledge, a public ledger can.

**Q: How is this different from Mundi or Bitso?**
Mundi does the same corridor (Mexican exporter → US factoring) but off-chain — we
compete on **on-chain FX (~0.5% vs ~3%)**, seconds-to-settle, and the
anti-double-pledge property. Bitso is a crypto on/off-ramp and FX rail, not an
invoice-financing underwriter — they're closer to a **partner** (liquidity /
MXN off-ramp) than a competitor.

**Q: RLUSD vs your self-issued USD?**
In the demo, **USD is a self-issued RLUSD stand-in** because **RLUSD isn't on
Devnet**, and **XLS-66/65 are Devnet-only**. We had to pick the network with the
lending primitives. On the Mainnet path the two converge: **RLUSD** as the
settlement asset once Lending/Vaults ship to Mainnet. The code already routes all
value through one configurable currency, so it's a config change, not a rewrite.

**Q: Custody and security?**
Demo wallets are custodial seeds created by the faucet — **fine for Devnet, not
the production model.** Production is **non-custodial**: exporters and lenders
sign with their own wallets (Xaman / xrpl-connect). The vault and loan broker are
on-chain objects with the broker posting **first-loss cover ($50k here)**;
lenders' downside is bounded before any principal is touched.

**Q: Regulatory path?**
Mexico: lending/financing is regulated under the **Ley Fintech** and supervised
by **CNBV**; we'd operate via a licensed entity or a regulated partner. US: moving
dollars implicates **state money-transmission** rules — handled via a licensed
custodian/partner rather than touched directly. Using **RLUSD** (an issued,
compliant stablecoin) on the Mainnet path keeps us inside a regulated asset.

**Q: What's real vs simulated in the demo?**
**Real and on-chain (Devnet):** the XLS-65 vault, lender deposits, the XLS-66
loan broker + cover, the USD/MXN AMM, every advance, the FX conversion, and the
repayment — all validated transactions you can open in the explorer.
**Simulated for the demo:** the actors are seeded faucet wallets, the FX peg is
seeded (~18 MXN/USD), invoice data is fixtures, and the "buyer settles" button
stands in for a real buyer paying at maturity. **No KYC/underwriting yet** —
that's the moat we'd build next.

---

## 5. Verified facts box

Pulled from `seed_demo.py`, `apps/invoices/views.py`, and `config/settings.py`.
**Live object IDs and tx hashes are not listed here — they change every reseed.
Read them off the "Capital & rails" tab and the proof boxes during the demo.**

| Fact | Value |
| --- | --- |
| Network | **XRPL Devnet** (`XLS-66`/`XLS-65` are Devnet-only) |
| Settlement assets | **USD** (RLUSD stand-in — RLUSD isn't on Devnet) + **MXN** |
| Advance rate | **95%** of invoice face |
| On-chain FX | **AMM, 0.5% trading fee** (`trading_fee=500`), peg **~18 MXN/USD** |
| Bank FX baseline | **~3% spread** (`BANK_FX_SPREAD = 0.03`) |
| Headline invoice | INV-2026-0042 · Aguacates de Michoacán → Walmart · **$48,000**, paid in MXN |
| Second invoice | INV-2026-0043 · → Kroger · **$26,500**, paid in USD |
| Advance on headline | **$45,600** USD (95% × $48k) |
| Exporter receives | **~813,000 MXN** — **~+24,000 MXN vs a bank** |
| Pool TVL | **~$400,000** (Anchor Yield Fund $250k + Sierra Capital Partners $150k) |
| First-loss cover | **$50,000** USD (posted by the broker) |
| XLS-66 interest | **~10% APR** (loan repays principal + interest → lender yield) |
| Live, on-chain objects | **XLS-65 vault**, **XLS-66 loan broker**, **USD/MXN AMM** — each with an explorer link |
| Per-advance txs | **2** (loan origination + FX conversion), both validated, both clickable |

> Rubric reminder: lead with **business** (40%) and **XRPL-technical** (30%).
> The demo's job is to make both undeniable in two minutes — real on-chain
> primitives, a real corridor, real money saved.
