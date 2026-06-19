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

## The 30-second version

- **XRPL is our settlement rail.** Postgres holds the actual business (invoices,
  users, terms). Don't put business logic on-chain. → [01](01-architecture.md)
- **Stack:** React+Vite (`xrpl.js`) / Django (`xrpl-py`) / Postgres. All three of
  our normal tools fit. → [01](01-architecture.md)
- **Testnet only.** Free faucet money, no risk. Never wire Mainnet into a
  hackathon build. → [07](07-security.md)
- **Headline Ripple tech:** RLUSD (stablecoin), native Escrow, Xaman (wallet
  UX), instant settlement vs SWIFT. → [02](02-xrpl-primer.md), [04](04-product.md)
