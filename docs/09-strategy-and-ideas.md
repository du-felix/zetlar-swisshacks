# 09 · Strategy & Ideas

Our reading of the [challenge brief](08-challenge-brief.md) and the candidate
directions. Captured so anyone can catch up and so we can revert to a discarded
idea later.

> **DECISION (2026-06-20): Direction A — Receivables financing, on Devnet.**
> We shipped **Float** (Mexican exporters → US buyers; see
> [04-product.md](04-product.md)). We chose **Devnet over Testnet** specifically to
> make the lending real: the **XLS-65 Single-Asset Vault** (lender pool) and
> **XLS-66 Lending Protocol** (loan origination) are live on Devnet but not yet on
> Testnet/Mainnet. The trade-off (noted in §3 below) is that **RLUSD isn't on
> Devnet**, so we use a self-issued `USD` token as its stand-in, plus an `MXN`
> token and an **AMM** for on-chain FX. **Roadmap caveat for the deck:** XLS-66 is
> Devnet-only and still **Draft** for Mainnet — cite the architecture as "the same
> as the amendments reach Mainnet," where `USD` maps to RLUSD. The candidate
> analysis below is left intact as the record of how we got here.

---

## 1. What the brief actually rewards

The rubric is **40% business / 30% XRPL-technical / 15% creativity / 10%
presentation / 5% design.** The organizers' verbal steer tells us how to read it:

> *Business case first. Solve a small real problem that prints money. Use XRPL
> surgically — everything on-chain must have a unique purpose.*

**The trap:** most teams will cram in amendments to look technical. That loses.
40% of the score — plus the people scoring it — care about a real, lucrative
problem solved cleanly.

**The core filter — the "why chain?" test:** every on-chain element must need one
of these, or it belongs off-chain in Postgres:
- a **shared ledger between parties who don't trust each other**, or
- **atomic / final settlement**, or
- **programmable money** (escrow, conditional release, composable collateral).

If a database does the job equally well, take it off-chain. That's literally what
"unique purpose" means.

## 2. The test every idea must pass

1. **Specific real pain** an institution feels and would pay to remove.
2. **Nameable, large revenue** (a number you can put on a slide).
3. **Every on-chain element passes the "why chain?" test.**
4. **A live Testnet/DevNet transaction this weekend.**
5. **Credible Mainnet path** (Ripple is building the rails).

## 3. ⚠️ Critical technical fork: RLUSD vs the lending amendments

The tech table hides a trap that **determines our architecture**:

- **RLUSD** is on **Testnet / Mainnet** — **not Devnet**.
- **XLS-66 (Lending)** and **XLS-65 (Vaults)** are **Devnet only**.

**You cannot use real RLUSD and the lending/vault amendments on the same network
right now.** So:

| Network | You get | You give up | Feel |
| --- | --- | --- | --- |
| **Testnet** | Real **RLUSD** + **MPTokens (XLS-33)** + **TokenEscrow (XLS-85)**, all live together | XLS-66 / XLS-65 (cite as Mainnet roadmap) | Lighter, real-stablecoin, business-forward |
| **Devnet** | **XLS-66** + **XLS-65** lending/vault "wow" | Real RLUSD (simulate with a Devnet IOU/MPToken) | Heavier, less docs, fake stablecoin |
| **Both** | Everything | Time — two deployments | Most complete, highest risk |

**Default lean (given the "don't over-engineer" steer): Testnet.** The entire core
loop can be *real* on one network; XLS-66/65 become "the same architecture as the
amendments reach Mainnet."

## 4. Amendment → unique purpose → network cheat-sheet

| Amendment | What it uniquely gives you | Network |
| --- | --- | --- |
| **MPTokens (XLS-33)** | A unique, transferable, non-duplicable claim (receivable, share, credential) with on-chain provenance | All |
| **TokenEscrow (XLS-85)** | Conditional/time-locked release of RLUSD or issued tokens with no trusted escrow agent | All |
| **RLUSD** | Instant, final, stable-value settlement; no nostro pre-funding; programmable | Testnet/Mainnet |
| **Single Asset Vault (XLS-65)** | Standardized pooled capital with on-chain NAV / shares | Devnet |
| **Lending Protocol (XLS-66)** | Native loan origination, collateral, interest accounting | Devnet |
| **Credentials / DID** | Verifiable identity / KYC / KYA attestations on-ledger | varies |
| **x402** | Pay-per-request settlement rail for agents (HTTP 402 + RLUSD) | see t54 SDK |

---

## 5. The candidate directions

### ⭐ Direction A — Receivables financing (Credit pillar) — *recommended*

**Pain (small, specific, huge market):** suppliers wait 30–90 days to get paid;
the global trade-finance gap is **~$2.5T (ADB, illustrative — verify for deck)**.
Financiers want safe, short-duration yield.

**Product:** a supplier tokenizes an approved invoice as an **MPToken**; an
institutional capital **vault** funds ~90% instantly in **RLUSD**; the buyer's
repayment is locked in **TokenEscrow** and auto-releases at maturity to lenders
with yield.

**The unique on-chain insight that wins "why chain?"** (not the obvious "fast
payments"):
> A tokenized receivable is a **single, unique, non-duplicable claim on a shared
> ledger** → it kills **double-pledging fraud** (the same invoice financed twice
> at two different banks — a real, expensive problem; cf. Greensill-style
> blowups). No single bank's private database can prevent it; a neutral shared
> registry uniquely can.

**Each primitive justified:** MPToken = unforgeable provenance + anti-double-pledge;
RLUSD = instant final settlement, no pre-funding; TokenEscrow = trust-minimized
repayment, no escrow agent.

**Revenue (illustrative):** 0.5–1.5% origination fee per invoice + the spread
between vault yield (~6–8% APY) and the supplier's cost of early payment.
*0.1% of a $2.5T market × 1% take ≈ $25M/yr.*

**How it scores:** real buyers + revenue + Ripple-built rails (40%); MPToken +
TokenEscrow + RLUSD live on-chain (30%); anti-double-pledge framing is non-obvious
(15%); "supplier paid in 8 seconds — here's the explorer link" is a killer demo
(10%+5%).

**Network/stack:** Testnet (real RLUSD + MPToken + TokenEscrow). Optional DevNet
PoC of XLS-66/65 for extra technical credit. We already scaffolded an
invoice/payments skeleton, so we have a head start.

**Risk:** modest. Keep scope to ONE flow end-to-end.

---

### Direction B — Agent payment governance (Agent pillar) — *bold / high ceiling*

**Pain:** as AI agents start transacting, finance/compliance can't let an
unbounded agent loose with money. There is no spending-control + compliance +
audit layer for autonomous agent payments.

**Product:** the "policy + compliance layer for agent payments on XRPL." Scoped
agent wallets with on-chain-enforced spending policies (limits, thresholds,
jurisdiction), **KYA** identity via **DID/Credentials**, and a compliance gate
(sanctions/policy screening) between the agent's payment **intent** and **RLUSD
settlement** — implemented over **x402** (see t54 SDK / facilitator in the brief).

**Unique on-chain purpose:** policy + identity + audit enforced **at settlement**,
not in a bank's backend; an agent literally cannot be handed a Visa card with
these guarantees. Strong "why chain + why now."

**Revenue:** a few bps on every agent transaction (toll booth) + SaaS per agent /
seat. Massive TAM **if** agent-commerce scales.

**How it scores:** highest **creativity (15%)** and presentation wow; satisfies the
pillar's hard requirement (≥1 autonomous on-chain tx within guardrails). **Risk on
viability (40%):** abstract buyer, easy to drift into "cool tech, unclear
business." Needs a crisp named customer + revenue story to win.

**Network/stack:** Testnet + RLUSD + x402 (t54 tooling) + Credentials. Heavier
moving parts (agent + policy engine + x402 + XRPL).

---

### Direction C — Cross-border treasury / FX (Payments pillar) — *safe but crowded*

**Pain:** cross-border B2B settlement via SWIFT takes days, costs %s, needs nostro
pre-funding, is opaque.

**Product:** instant RLUSD settlement corridors (optionally cross-currency via the
built-in DEX / path payments), with live cost + finality contrast vs SWIFT.

**Unique on-chain purpose:** instant final settlement + no pre-funded nostro
accounts. Real, but **table-stakes at a Ripple event** — every team does this, so
differentiation and "unique" are hard, and payment margins are thin (money is in
volume, hard to show in a weekend).

**How it scores:** easiest to build and demo (10%+5% easy), but weakest on
viability differentiation (40%) and creativity (15%). **Rank: third unless we have
a specific corridor / design partner.**

**Network/stack:** Testnet + RLUSD. Lightest build (closest to current scaffold).

---

## 6. Optional creativity multiplier — a thin AI-agent layer

Agent integration *inside* the Payments or Credit pillars is explicitly recognized
under **Creativity (15%)**. So on **Direction A** (or C) we can add a tasteful
autonomous-agent flourish **without** becoming an abstract agent demo:

> An AI **underwriting/treasury agent** that, within a spending policy + KYA
> credential, **autonomously executes the funding transaction** on-chain (releases
> RLUSD from the vault, locks repayment in escrow).

That touches all three pillars — anchored by a real business — and satisfies the
agent pillar's "guarded autonomous on-chain tx" requirement. **Optional**; add only
if core is solid. Don't let it balloon scope (the over-engineering trap).

## 7. Side-by-side

| | A · Receivables | B · Agent governance | C · Cross-border FX |
| --- | --- | --- | --- |
| Pillar | Credit | Agent | Payments |
| Viability (40%) | **High** | Medium (buyer fuzzy) | Medium (crowded) |
| Technical (30%) | High | High | Medium |
| Creativity (15%) | Medium (+agent → High) | **Highest** | Low |
| Build risk | Low–Med | **Med–High** | **Low** |
| Demo wow | High | High | Medium |
| Network | Testnet | Testnet | Testnet |
| Head start from scaffold | **Yes** | Partial | Yes |

## 8. Recommendation (not a decision)

Lead with **A (Receivables financing)** on **Testnet**, optionally + the AI
underwriting agent for creativity. It best satisfies all five tests, leans into
the 40% business weight, has a defensible non-obvious on-chain moat, and reuses our
scaffold. **B** is the high-risk/high-reward alternative if the team is more
excited by the agent frontier.

**Whatever we pick:** one flow, end-to-end, real on-chain, on Testnet, with a
business model and a Mainnet roadmap slide. See [04-product.md](04-product.md) for
MVP scope + demo-script patterns, [02](02-xrpl-primer.md)/[06](06-xrpl-recipes.md)
for the XRPL how-to.
