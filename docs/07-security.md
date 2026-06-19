# 07 · Security

Fintech, even at a hackathon. Read this once — it's 10 minutes that prevents the
two ways teams embarrass themselves on stage (leaked key, or money moving wrong).

## The golden rules

1. **Testnet only.** Never point this build at Mainnet. Faucet money is free and
   worthless — that's the point. No real funds touch a weekend build.
2. **Never commit or share a seed.** A seed (`s…`) *is* the account. Not in git,
   not in Slack, not on a shared screen. `.gitignore` blocks `.env`; keep it that
   way. Treat Testnet seeds as practice for the real habit.
3. **The backend is custodial — own that.** In this scaffold Django stores Testnet
   seeds in Postgres to sign on users' behalf. That is fine for a demo and
   **unacceptable for production.** Say so in your pitch.

## Key management

| | Hackathon (now) | Production (the "next steps" slide) |
| --- | --- | --- |
| Where seeds live | Postgres, Testnet only | **Never** raw in a DB. Use a KMS/HSM, or don't hold them at all. |
| Signing | Backend (`xrpl-py`) | Non-custodial via **Xaman**, or HSM-backed signer |
| Blast radius if leaked | Zero (fake money) | Catastrophic |

Seeds are **never** returned by our API or shown in the Django admin
(`XrplWalletSerializer` excludes it; admin excludes it). Keep it that way if you
add endpoints.

## Money-movement correctness

- **Use `Decimal`/strings for amounts, never `float`.** Floats lose precision and
  in finance that's a bug, not a rounding quirk.
- **Convert to drops explicitly** (`xrp_to_drops`). The ledger rejects malformed
  amounts, but a wrong unit (XRP vs drops) is a 1,000,000× error.
- **Wait for validation.** `submit_and_wait` blocks until `validated: true`.
  Don't treat "submitted" as "settled" — check `meta.TransactionResult ==
  "tesSUCCESS"`.
- **Idempotency: don't double-pay.** A network retry can resubmit. Guard with the
  DB: we store `tx_hash` `unique=True` on `OnChainPayment`. Before re-sending,
  check whether you already have a validated record. For stricter control,
  set/track the account `Sequence` per payment.
- **Mind the reserve.** An account can't go below its base + owner reserve. A
  payment that would breach it fails — surface that clearly, don't retry blindly.
- **Destination tags.** Sending to an exchange/custodian usually requires a
  `DestinationTag`. Irrelevant between your own wallets, but know it exists before
  you demo a deposit to a third party.

## Input handling

- **Validate server-side.** Never trust the client for amount, destination, or
  source. Our views check required fields and numeric amounts — keep that up as
  you add endpoints.
- **Don't echo secrets in errors/logs.** When logging a failed tx, log the hash
  and result code, not the seed or full signed blob.
- **Permissions are wide open** (`AllowAny`) for hackathon speed. If you expose
  the app publicly, add auth before anyone can mint wallets / move funds on your
  node.

## Operational notes

- **Public nodes rate-limit.** `s.altnet.rippletest.net` is shared. If you hit
  limits under demo load, slow down or run a local `rippled`/use a cluster.
- **Amendments differ by network.** A feature on Devnet may not be on Testnet yet.
  Keep the whole team on **one** network (Testnet) to avoid "works on my machine."

## Do-not-do list

- ❌ Mainnet anything.
- ❌ Seeds in git / chat / screen-share / logs.
- ❌ `float` for money.
- ❌ Treating "submitted" as "settled."
- ❌ Returning a seed from any API endpoint.
- ❌ Reusing a Testnet wallet/seed on Mainnet later. Generate fresh.
