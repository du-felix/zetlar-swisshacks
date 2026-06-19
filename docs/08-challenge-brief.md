# 08 · Challenge Brief (official)

Verbatim reference of Ripple's SwissHacks challenge, reformatted for readability.
This is the **canonical source** — when in doubt, this doc wins. Our strategy and
candidate ideas are in [09-strategy-and-ideas.md](09-strategy-and-ideas.md).

> **Event:** SwissHacks, Zurich, **19–21 June 2026**.
> **Case partner:** Ripple. **Theme:** Future of Finance on XRPL.

---

## Challenge title

**Future of Finance on XRPL: Payments, Credit & Agent Financial Infrastructure**

## Problem description

Institutional financial services across payments, credit, and treasury remain
trapped in legacy infrastructure that is fragmented, slow, and costly. DeFi has
shown the potential of on-chain primitives, but most protocols target retail and
lack the compliance, scalability, and reliability institutions require. In
parallel, AI agents are emerging to automate complex financial workflows, yet the
financial infrastructure they need to operate autonomously in institutional
environments (verified identity, spending controls, compliant settlement,
governed sub-agents) does not yet exist.

## Case introduction

Ripple's Institutional DeFi strategy has three pillars: **Payments & FX**,
**Credit & Lending**, and **Agent Financial Infrastructure**. XRPL amendments
including the **Lending Protocol (XLS-66)** and **Single Asset Vaults (XLS-65)**
cut across all three and enable institutional-grade products on-chain.

Build a working prototype that addresses a genuine institutional pain point in
one or more pillars and shows a credible path to Mainnet. Both crypto-native
teams and fintech teams integrating XRPL into an existing product are welcome.

## Potential users

Banks, asset managers, treasury departments, fintech companies, and institutional
investors seeking on-chain lending, borrowing, payments, vault management, and
tokenized-asset solutions. Secondary: developers building institutional tooling,
and enterprises leveraging AI agents for automated on-chain financial operations.

## The three pillars / use cases

Teams can build within one pillar or combine across pillars. Solutions may use
RLUSD and/or AI agents to orchestrate workflows.

### Payments & FX
Reimagine how money moves: cross-border corridors that settle in seconds using
RLUSD; FX settlement layers that remove intermediaries; B2B platforms with
programmable invoice logic and automatic reconciliation; treasury tools that
optimize cross-border fund movement; lending-backed liquidity pools that make
emerging-market corridors viable without heavy pre-funding.

### Credit & Lending
Fix how credit works: trade-finance platforms that tokenize receivables so
suppliers get paid today instead of in 90 days; institutional lending markets
backed by on-chain collateral; RLUSD-collateralized credit facilities with
dynamic interest-rate models; supply-chain finance connecting buyers, suppliers,
and lenders on one ledger; capital-mobility solutions across on-chain products.
**The Lending Protocol (XLS-66) is the technical anchor.**

### Agent Financial Infrastructure
About the financial infrastructure agents need — *not* about building AI. **A
winning submission must include at least one on-chain transaction executed
autonomously by an agent within institutional guardrails** (spending limits,
policy enforcement, compliance checks, or audit trails). Example angles:

- **Know Your Agent (KYA):** identity verification for agents using DID,
  Credentials, and Permissioned Domains.
- **Agent Wallets with Spending Policies:** corporate-grade controls (limits,
  approval thresholds, jurisdiction restrictions, audit trails).
- **Regulated Settlement for Autonomous Payments:** a compliance layer between an
  agent's payment intent and the settled transaction — sanctions screening +
  policy validation with RLUSD settlement (e.g. in an x402 flow).
- **Agent-to-Agent Funding & Delegation:** a parent agent that deploys, funds, and
  governs sub-agents with scoped wallets and task-specific permissions via x402
  and RLUSD.

> Agent integration *within* the Payments & FX or Credit pillars is also
> recognized under **Creativity & Innovation**. Teams need not arrive with a use
> case; mentors can help scope an integration during the event.

## Expected outcome

A working prototype deployed on **XRPL Testnet or DevNet** demonstrating an
institutional DeFi use case in one or more pillars, leveraging amendments such as
Lending (XLS-66), Single Asset Vaults (XLS-65), MPTokens, TokenEscrow, and
Credentials. May incorporate RLUSD and/or AI agents. **Must drive real on-chain
activity and show a credible path to Mainnet.**

### Submission requirements
- Working prototype deployed on XRPL Testnet or DevNet
- Public GitHub repository with documentation and a demo video
- Clear demonstration of on-chain transactions
- Explanation of which XRPL features and amendments are used
- If applicable, demonstration of AI agent interaction with XRPL
- A slide deck supporting the pitch (**max 10 slides**)
- Developer feedback form: https://forms.gle/A8AY3HXWiSxSJ2pA7

### Presentation format
**5–10 minute live demo + pitch**, then **3 minutes Q&A** with the jury. Cover:
problem statement, solution architecture (which amendments/features are used), a
**live demo on Testnet or DevNet**, business model, and go-to-market.

## Judging criteria

| Criterion | Description | Weight |
| --- | --- | ---: |
| **Viability & Feasibility** | Business model, institutional market fit, path to Mainnet. Prototype maturity, working on-chain transactions, deployment readiness | **40%** |
| **Technical Integration / Use of XRPL Features** | Effective use of amendments (e.g. XLS-65, XLS-66), SDKs, integrations | **30%** |
| **Creativity & Innovation** | Originality; novel use of Lending, Vaults, and/or AI agents | **15%** |
| **Presentation** | Clarity and impact of the pitch, storytelling, live demo quality | **10%** |
| **Design & Usability** | UX, interface quality, suitability for institutional users | **5%** |

## Available technology

| Component | Description | Status |
| --- | --- | --- |
| **MPTokens (XLS-33)** | Multi-Purpose Tokens for flexible token issuance | Mainnet / Testnet / Devnet |
| **Lending Protocol (XLS-66)** | On-chain lending and borrowing | **Devnet only** |
| **Single Asset Vault (XLS-65)** | Tokenized vault primitive for asset management | **Devnet only** |
| **TokenEscrow (XLS-85)** | Escrow for tokenized assets (incl. RLUSD/IOUs) | Mainnet / Testnet / Devnet |
| **RLUSD** | Ripple's USD-backed stablecoin | **Mainnet / Testnet** (not Devnet) |
| **xrpl.js** | JavaScript SDK | Ready |
| **xrpl4j** | Java SDK | Ready |
| **xrpl-py** | Python SDK | Ready |

**Amendment standards (XLS specs):**
- MPTokens (XLS-33): https://github.com/XRPLF/XRPL-Standards/tree/master/XLS-0033-multi-purpose-tokens
- Lending Protocol (XLS-66): https://github.com/XRPLF/XRPL-Standards/tree/master/XLS-0066-lending-protocol
- Single Asset Vault (XLS-65): https://github.com/XRPLF/XRPL-Standards/tree/master/XLS-0065-single-asset-vault
- TokenEscrow (XLS-85): https://github.com/XRPLF/XRPL-Standards/tree/master/XLS-0085-token-escrow

**Documentation:**
- XRPL docs: https://xrpl.org/docs · tutorials: https://xrpl.org/docs/tutorials
- Lending Protocol (Ripple OSS): https://opensource.ripple.com/docs/xls-66d-lending-protocol/concepts/lending-protocol
- Single Asset Vaults (Ripple OSS): https://opensource.ripple.com/docs/xls-65d-single-asset-vault
- Tutorial — Create a Single Asset Vault: https://xrpl.org/docs/tutorials/defi/lending/use-single-asset-vaults/create-a-single-asset-vault
- Tutorial — Create a Loan Broker: https://xrpl.org/docs/tutorials/defi/lending/use-the-lending-protocol/create-a-loan-broker
- XRPLF GitHub: https://github.com/XRPLF

## Suggested tech stack

No specific stack required. Entry points:
- **xrpl.js** (JS/TS): https://xrpl.org/docs/tutorials/get-started/get-started-javascript
- **xrpl-py** (Python): https://xrpl.org/docs/tutorials/get-started/get-started-python
- **xrpl4j** (Java): https://xrpl.org/docs/tutorials/get-started/get-started-java
- **xrpl-connect** (wallet connector: Xaman, Crossmark, GemWallet, WalletConnect): https://github.com/XRPL-Commons/xrpl-connect
- **RLUSD** as the stable, programmable settlement asset
- Workshop materials provided during the hackathon

## Resources & further information

**Resources index:** https://linktr.ee/rippledevrel

**Core XRPL:**
- Docs & API: https://xrpl.org/docs
- Open source Ripple: https://opensource.ripple.com
- Sample scripts / starter code: https://github.com/RippleDevRel/xrpl-js-python-simple-scripts
- XRPL CLI (xrpl-up): https://github.com/ripple/xrpl-up
- Context7 (XRPL): https://context7.com/?q=xrpl

**RLUSD:**
- Stablecoin docs: https://docs.ripple.com/products/stablecoin
- Testnet faucet (Testnet only, **not** Devnet): https://tryrlusd.com

**XRPL AI & agent resources:**
- XRPL AI tools (Skills + MCP): https://xrpl.org/resources/dev-tools/ai-tools
- XRPL x402 facilitator: https://xrpl-x402.t54.ai/#setup
- x402Secure Service: https://www.x402secure.com/
- Claw Credit (autonomous agent credit via x402): https://www.claw.credit
- x402 XRPL SDK: https://github.com/t54-labs/x402-xrpl
- RLUSD CLI: https://github.com/t54-labs/rlusd-cli
- RLUSD Agent Skills: https://github.com/t54-labs/rlusd-skills
- OpenWallet Standard: https://openwallet.sh

> All solutions should address a genuine institutional pain point, drive real
> on-chain activity, and demonstrate a credible path to Mainnet. Mentors are
> on-site to help scope an integration.

## Point of contact

| Role | Name | Department / Contact |
| --- | --- | --- |
| Hackathon Lead / Jury | **Maxime Dienger** | Developer Relations · maximed@ripple.com |
| Jury Member | **Whittney Levitt** | Director, Ecosystem Growth · wlevitt@ripple.com |

**Availability:** in person throughout the event. Mentors on-site the evening of
**19 June** (after presentations) and **20 June, 09:00–19:00**. Both contacts also
reachable by email.

## Prize

Each winning team member receives:
- **Point Zero Forum Pitch** — opportunity to pitch at the Point Zero Forum (**23 June 2026**).
- **Ripple Builder Award** — top teams fast-tracked for Ripple's builder grants program, with funding for Mainnet deployment.
- **Fintech Solutions Lab** — projects with institutional market fit considered for Ripple's Fintech Program (co-create with institutional partners + go-to-market support).

---

## Organizer guidance (verbal, from us speaking to them)

> "Build the business case — something **actually useful**, that may solve a
> **small problem** but can **generate a lot of money** on top of XRPL. You have
> to use XRPL, but **don't focus too much on just being technical** and doing
> everything through XRPL. **Everything you do on the chain should have a purpose
> that's unique.**"

This is the single most important steer we have. Its implications are worked out
in [09-strategy-and-ideas.md](09-strategy-and-ideas.md).
