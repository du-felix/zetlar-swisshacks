# Team Handbook

Everything a 5-person team needs to ship a fintech product on the XRP Ledger
this weekend. Read in order if you're new; jump around if you're not.

| #  | Doc | What's in it | Read if you're… |
| -- | --- | ------------ | --------------- |
| 01 | [Architecture](01-architecture.md) | The stack, why it fits, the core mental model, system diagram | everyone (5 min) |
| 02 | [XRPL Primer](02-xrpl-primer.md) | Accounts, tokens, RLUSD, escrow, networks, `xrpl.js` vs `xrpl-py`, Xaman | everyone |
| 03 | [Getting Started](03-getting-started.md) | Clone → run backend + frontend + DB in 10 min, troubleshooting | everyone, first |
| 04 | [Product](04-product.md) | The two product directions, MVP scope, demo script, pitch angles | PM + whoever demos |
| 05 | [Team Conventions](05-team-conventions.md) | Git flow, code style, env/secrets, who-owns-what for 5 devs | everyone |
| 06 | [XRPL Recipes](06-xrpl-recipes.md) | Copy-paste snippets: fund, pay, trust lines/RLUSD, escrow, listen, Xaman | backend + frontend devs |
| 07 | [Security](07-security.md) | Key management, reserves, idempotency, the do-not-do list | everyone (10 min) |
| 08 | [Challenge Brief](08-challenge-brief.md) | The **official Ripple challenge** (verbatim): pillars, rules, amendments, judging, prize, contacts | everyone (canonical) |
| 09 | [Strategy & Ideas](09-strategy-and-ideas.md) | What the brief rewards, the RLUSD/Devnet fork, the 3 candidate directions, scoring | everyone (direction chosen — see 09) |
| 10 | [Risk Engine](10-risk-engine.md) | The underwriting scorecard, hard gates, CFDI/credit data feeds (real vs stub), API | risk + frontend devs |
| 11 | [Demo & Pitch](11-demo-and-pitch.md) | 2-min live demo script, pitch narrative, judge FAQ, verified numbers | whoever demos |
| 12 | [Product Spec](12-product-spec.md) | Customer journey, collection/VAN architecture, pricing, regulatory + Mundi GTM | PM + founders |
| 13 | [Structured Product](13-structured-product.md) | "Float Yield": the tranched senior/junior fund (XLS-65 + XLS-66 + XLS-33 MPT), leverage from the capital stack, waterfall, CVaR honesty rules | finance + whoever pitches the moat |
| 14 | [Going on-chain](14-going-on-chain.md) | Production readiness: Devnet PoC → mainnet. RLUSD/MXN, amendment dependency, custody, default oracle, investor gating, legal/SPV, phased rollout | eng leads + founders |
| — | [Demo Script](DEMO.md) | Pitch, live click-through, business model, why-XRPL, jury Q&A | whoever demos |
| — | [Deployment](DEPLOYMENT.md) | Host it: Vercel + Railway + Supabase, env vars, seeding, troubleshooting | whoever deploys |

> **Reading the case?** Start with **[08](08-challenge-brief.md)** (what Ripple
> asked for) then **[09](09-strategy-and-ideas.md)** (what we make of it). The
> direction is **chosen: receivables financing on Devnet** — see 09 and [11](11-demo-and-pitch.md).

## The 30-second version

- **XRPL is our settlement rail.** Postgres holds the actual business (invoices,
  users, terms). Don't put business logic on-chain. → [01](01-architecture.md)
- **Stack:** React+Vite (`xrpl.js`) / Django (`xrpl-py`) / Postgres. All three of
  our normal tools fit. → [01](01-architecture.md)
- **Devnet only** (XLS-65/66 lending live there). Free faucet money, no risk.
  Never wire Mainnet into a hackathon build. → [07](07-security.md)
- **Headline Ripple tech:** RLUSD-class stablecoin, XLS-65 vault + XLS-66 lending,
  AMM FX, XLS-70 credentials, instant settlement vs SWIFT. → [04](04-product.md), [11](11-demo-and-pitch.md)
