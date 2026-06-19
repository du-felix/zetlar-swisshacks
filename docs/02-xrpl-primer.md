# 02 · XRPL Primer

Just enough XRP Ledger to be productive. XRPL is a ~3.5s-finality, low-fee public
ledger with **payments, a built-in DEX, escrow, and token issuance as native
features** — no smart contract required for most fintech flows.

## Core concepts

| Concept | What you need to know |
| ------- | --------------------- |
| **Account / address** | Starts with `r…` (e.g. `rEXAMPLE…`). Created by funding it. Identified by an address; controlled by a **seed** (secret, starts with `s…`). |
| **Drops / XRP** | 1 XRP = 1,000,000 drops. The ledger speaks drops (integers); always convert with `xrp_to_drops` / `dropsToXrp`. |
| **Reserve** | Each account must hold a small XRP reserve (base + per-object). You can't spend below it. This is why a "10 XRP" account shows usable < 10. |
| **Fee** | Tiny (~0.00001 XRP/tx). Destroyed, not paid to a validator. |
| **Finality** | A transaction is final when `validated: true` (~3–5s). No "wait for N confirmations." |
| **Sequence** | Per-account tx counter. `submit_and_wait` autofills it — don't manage it by hand. |

## Tokens & trust lines (this is how RLUSD works)

XRPL has two kinds of value:

1. **XRP** — the native asset. No setup to receive.
2. **Issued tokens (IOUs)** — everything else, including stablecoins. To *hold* an
   issued token you must first create a **trust line** to the issuer (`TrustSet`).
   A token is identified by `(currency code, issuer address)`.

**RLUSD** = Ripple's USD stablecoin, an issued token on XRPL. To use it:
set a trust line to the RLUSD issuer, then receive/send it like any IOU.
For a fintech demo, **denominate invoices/loans in RLUSD, not raw XRP** — it
removes the "crypto is volatile" objection and is the obvious Ripple-native fit.
(Get RLUSD on Testnet via Ripple's faucet/issuer; see [06](06-xrpl-recipes.md).)

## Native features you can build on (no smart contract needed)

- **Payment** — send XRP or an issued token. Supports **cross-currency** delivery
  via pathfinding + the built-in DEX (pay in X, recipient gets Y).
- **Escrow** — lock XRP until a **time** (`FinishAfter`) or a **crypto-condition**
  (a hashlock) is met, with an optional cancel-after. Maps directly onto invoice
  repayment and lending collateral.
- **Payment Channels** — off-ledger streaming micropayments, settled on close.
- **DEX / AMM** — order book and automated market maker built into the ledger.
- **DID / Credentials** — on-ledger identity primitives (newer amendments) for KYC-style attestations.

## Networks

| Network | JSON-RPC | WebSocket | Faucet? |
| ------- | -------- | --------- | ------- |
| **Testnet** (our default) | `https://s.altnet.rippletest.net:51234` | `wss://s.altnet.rippletest.net:51233` | ✅ free |
| Devnet (bleeding-edge amendments) | `https://s.devnet.rippletest.net:51234` | `wss://s.devnet.rippletest.net:51233` | ✅ free |
| Mainnet (real money) | `https://xrplcluster.com` | `wss://xrplcluster.com` | ❌ |

Faucet wallets are created for you by `generate_faucet_wallet()` (py) — no manual
funding. Explorer: **https://testnet.xrpl.org** (paste any address or tx hash).

## Libraries

| Lib | Lang | Use it for |
| --- | ---- | ---------- |
| **`xrpl-py`** | Python | Our backend. Signing + submitting from Django. Installed (v5). |
| **`xrpl.js`** | TS/JS | Our frontend. Browser ledger reads, building/signing tx client-side. Installed (v5). |
| **`xumm-sdk`** | TS/JS | Optional. Xaman (wallet) sign-requests for non-custodial UX. |

Both core libs share the same model names (`Payment`, `AccountInfo`, `TrustSet`,
`EscrowCreate`…), so snippets translate almost 1:1 between them.

## Xaman (formerly Xumm) — the wallet

Xaman is *the* XRPL mobile wallet. Instead of holding a user's seed, you create a
**sign request**; the user approves it on their phone (QR / deep link) and the
signed tx hits the ledger. This is the clean **non-custodial** UX and a strong
demo moment. Use it when "users bring their own wallet"; use our custodial
backend wallets when you control the accounts (simpler for a first demo).

## When you actually need smart contracts

You probably don't this weekend. But if the logic is genuinely on-chain
(autonomous lending pools, liquidations):

- **XRPL EVM sidechain** — Solidity + standard EVM tooling (Hardhat, MetaMask,
  ethers/viem). A separate chain bridged to XRPL.
- **Hooks** — small WASM "smart contract" snippets, available on the **Xahau**
  sidechain (not XRPL Mainnet).

Both are a different paradigm and a time sink. Default to **off-chain logic +
native escrow**. Revisit only if a judge specifically asks "why not on-chain?"
— and even then, the answer "settlement on XRPL, logic off-chain for speed and
auditability" is a strong one.
