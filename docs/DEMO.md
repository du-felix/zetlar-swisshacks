# DEMO — Presenter Script & Talking Points

**SwissHacks · Ripple "Future of Finance on XRPL" · Pillar: Credit & Lending**

> Read this 2 minutes before pitching. **Bold = say it out loud / do it.** Keep it tight, keep it confident.

---

## 1. One-line pitch

> **"We pay suppliers today for invoices their customers won't settle for 60 days — instantly, in stablecoin, on the XRP Ledger. We make money on the discount and on the float."**

---

## 2. The problem — 30-second hook

- **"Every business here is owed money it can't touch yet."**
- An SME ships goods, sends an invoice, then **waits 30–90 days** to get paid. That's a cash-flow hole that kills payroll and growth.
- The fix today — trade finance — is **slow, paper-heavy, and bank-siloed.**
- **The gap is roughly $2.5 trillion** *(ADB — mark "verify for deck")*. This is not a niche.
- **"We close that gap in seconds, and we kill a fraud that has blown up multi-billion-dollar lenders."**

---

## 3. The live demo — click-through (the heart of the pitch)

> Screen = our dashboard. One invoice. One button. One real on-chain transaction.

**Step 1 — Set the scene** *(point at the card)*
- On screen: an invoice — **Buyer: ACME Corp · Supplier: SwissSME AG · 30,000 USD · due in 60 days · status: "Awaiting financing."**
- **Say:** "This is normal business software. SwissSME is owed 30,000 dollars, but not for two months."

**Step 2 — The one click**
- **Click "Get paid now."**
- **Say:** "The supplier doesn't want to wait. So they tap one button."

**Step 3 — Settlement happens**
- On screen: the vault sends **~29,400 USD to the supplier's wallet on XRPL Testnet**; the card flips to **"Financed."**
- **Say:** "Our institutional vault just paid them — in a USD stablecoin, settled on-chain, in seconds. No bank, no wire, no waiting."

**Step 4 — THE CLIMAX: prove it's real** *(slow down here)*
- **Click the explorer link → opens `testnet.xrpl.org` on the real transaction.**
- **Say:** **"This just happened. For real. On a public ledger. For a fraction of a cent. Anyone in this room can verify it right now."**
- *(Beat. Let it land. This is the moment that wins the demo.)*

**Step 5 — The roadmap close** *(one breath, don't linger)*
- **Say:** "That invoice is **tokenized** — a unique claim on a shared ledger, so it **can't be financed twice**. And the buyer's repayment auto-releases from **on-chain escrow** at maturity — no middleman."

---

## 4. The business model — two revenue streams

> **Say:** "We don't charge a subscription. We earn the way real finance earns — two ways."

**Stream 1 — The Discount (the fee)**
- Buy the **30,000** invoice today for **~29,400**. Collect the **full 30,000** at maturity.
- **The 600 spread is our fee.** ~2% for ~60 days of capital.
- The supplier *chooses* that "negative yield" — **instant cash beats waiting.**

**Stream 2 — The Float (the quiet engine)**
- Idle vault capital + the repayment buffer earn **short-term yield** — repo, T-bills, money-market.
- **Say:** "This is exactly how Circle earns on USDC reserves, and how payment companies earn on float. **At scale it can rival the fees.**"

> **Punchline:** "We get paid on the spread *and* on the money sitting still. Two streams, one platform."

---

## 5. Why XRPL / why on-chain — for the judges

> **Say:** "Every on-chain piece earns its place. If a database could do it, we'd use a database. Here's why it can't."

**1. Kills double-financing fraud** *(the non-obvious winner)*
- A tokenized receivable is a **single, unique, non-duplicable claim on a shared ledger.**
- The same invoice pledged to two banks is a **real, expensive problem** — cf. **Greensill-style** blowups.
- **"No single bank's private database can stop this. A neutral shared ledger uniquely can."**

**2. Instant, final, 24/7 settlement**
- Suppliers paid in **seconds**, in a stablecoin — **no nostro pre-funding, no SWIFT lag.**

**3. Trust-minimized repayment**
- On-chain **escrow auto-releases** the buyer's repayment at maturity — **no custodian, no escrow agent.**

**XRPL features — live now:** issued-currency stablecoin (→ **RLUSD**) + **Payments**.
**Production rails (roadmap):** **Single Asset Vault (XLS-65)**, **Lending Protocol (XLS-66)**, **TokenEscrow (XLS-85)**.

---

## 6. Path to mainnet

- **Today, live:** the full loop runs **real on XRPL Testnet** — self-issued test-USD now, **RLUSD is already live on mainnet** and is a drop-in swap.
- **Vault & lending:** **XLS-65 / XLS-66** become our production rails for pooled capital, on-chain NAV, and native loan accounting as they reach mainnet.
- **Repayment:** **XLS-85 TokenEscrow** for trust-minimized, time-locked release.
- **Say:** "Same architecture. We're early to rails **Ripple itself is building.**"

---

## 7. Anticipated Q&A — have these ready

**Q: Why blockchain and not just a database?**
> A single bank's database can't stop the **same invoice being financed twice at a different bank** — that's a real, multi-billion-dollar fraud. Only a **neutral, shared ledger** makes a receivable a unique, non-duplicable claim. The settlement and escrow also need finality a DB can't give. Everything else *is* in our database — on-chain only where it must be.

**Q: What about regulation / KYC?**
> We're a B2B platform onboarding **vetted suppliers and buyers** — KYC/KYB at onboarding, same as any lender. Stablecoin settlement (**RLUSD**) is the regulated, compliant rail. On the roadmap: **on-ledger Credentials/DID** for KYA attestations. We're not retail; we're institutional.

**Q: How do you source the lending capital?**
> An **institutional capital vault** — the same money funds (private credit, treasury desks) already chasing **safe, short-duration yield**. Receivables are short-tenor and backed by an approved invoice. **XLS-65 vaults** standardize pooled capital with on-chain NAV and shares, which is exactly what those LPs want.

**Q: What's actually defensible?**
> The **shared registry of financed receivables** — a network effect. The more invoices on the ledger, the better everyone can detect double-pledging, which **no single bank can replicate alone.** Plus the float economics improve with scale. The moat is the **neutral network**, not the app.

**Q: Why XRPL vs Ethereum?**
> **RLUSD is Ripple-native** — stable settlement with no volatility objection. XRPL gives **sub-cent fees, 3–5 second finality, and built-in primitives** (issued currencies, escrow, vaults, lending) — **no risky custom smart contracts.** Purpose-built for payments and credit, not a general VM we'd have to secure ourselves.

**Q: What's the credit risk — what if the buyer doesn't pay?**
> We finance **approved invoices from creditworthy buyers** and price the discount to the risk. At scale, the vault **diversifies across many invoices**, and repayment is locked in **on-chain escrow** at maturity. Underwriting is where we add a thin **AI/treasury agent** to score and fund within policy.

---

> **Closing line:** "Suppliers paid in seconds. Fraud designed out by the ledger. Two revenue streams. And rails Ripple is already building. **That's the future of finance on XRPL.**"
