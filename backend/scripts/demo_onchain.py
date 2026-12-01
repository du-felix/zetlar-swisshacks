"""
Produce REAL on-chain RLUSD stablecoin transactions on XRPL Testnet for the demo video.

Roles:
  issuer   -> issues the RLUSD stablecoin (40-char hex currency code)
  lender   -> the lending pool / vault that holds RLUSD
  exporter -> receives the invoice advance in RLUSD

Headline tx: lender -> exporter  (the invoice advance, a genuine holder-to-holder
stablecoin payment, validated on the public Testnet ledger).

Writes results to demo-video/public/onchain.json for Remotion to render.
"""
import json
import os
import time
from pathlib import Path

from xrpl.clients import JsonRpcClient
from xrpl.wallet import Wallet, generate_faucet_wallet
from xrpl.models.transactions import (
    Payment,
    TrustSet,
    AccountSet,
    AccountSetAsfFlag,
)
from xrpl.models.amounts import IssuedCurrencyAmount
from xrpl.transaction import submit_and_wait
from xrpl.utils import xrp_to_drops

TESTNET_RPC = "https://s.altnet.rippletest.net:51234"
EXPLORER_TX = "https://testnet.xrpl.org/transactions/"
EXPLORER_ACCT = "https://testnet.xrpl.org/accounts/"

# RLUSD as a 40-char hex currency code (ASCII "RLUSD" right-padded with zeros).
RLUSD = "524C555344000000000000000000000000000000"

OUT = Path(__file__).resolve().parents[2] / "demo-video" / "public" / "onchain.json"


def log(msg):
    print(f"[demo] {msg}", flush=True)


def fund(client, name, attempts=40, wait=20):
    """Faucet-fund a wallet, retrying through the public faucet's rate limit (429)."""
    last = None
    for i in range(1, attempts + 1):
        try:
            w = generate_faucet_wallet(client, debug=False)
            log(f"  {name:8s} {w.address}  (faucet ok)")
            return w
        except Exception as e:  # noqa: BLE001 - faucet flakiness incl. 429
            last = e
            msg = str(e)
            short = "429 rate limit" if "429" in msg else msg[:80]
            log(f"  {name}: faucet attempt {i}/{attempts} failed ({short}); waiting {wait}s")
            time.sleep(wait)
    raise RuntimeError(f"faucet exhausted for {name}: {last}")


def submit(tx, wallet, client, label):
    log(f"submitting {label} ...")
    resp = submit_and_wait(tx, client, wallet)
    res = resp.result
    meta = res.get("meta", {})
    engine = meta.get("TransactionResult") if isinstance(meta, dict) else None
    h = res.get("hash", "")
    log(f"  -> {label}: {engine}  hash={h}  validated={res.get('validated')}")
    return {
        "label": label,
        "hash": h,
        "engine_result": engine,
        "validated": bool(res.get("validated")),
        "ledger_index": res.get("ledger_index"),
        "explorer": EXPLORER_TX + h,
    }


def main():
    client = JsonRpcClient(TESTNET_RPC)

    log("funding ONE wallet from the Testnet faucet, then activating the rest on-chain ...")
    issuer = fund(client, "issuer")
    # Generate the other two locally; activate them with an XRP payment from the issuer.
    lender = Wallet.create()
    exporter = Wallet.create()
    log(f"  lender   {lender.address}  (will be activated on-chain)")
    log(f"  exporter {exporter.address}  (will be activated on-chain)")

    txs = []

    # 0) Activate lender + exporter with a funding XRP payment (creates the accounts).
    for w, name in ((lender, "lender"), (exporter, "exporter")):
        submit(
            Payment(account=issuer.address, destination=w.address, amount=xrp_to_drops(25)),
            issuer, client, f"activate {name} (+25 XRP)",
        )

    # 1) Issuer enables DefaultRipple so its token can move between holders.
    txs.append(submit(
        AccountSet(account=issuer.address, set_flag=AccountSetAsfFlag.ASF_DEFAULT_RIPPLE),
        issuer, client, "issuer: enable RLUSD circulation",
    ))

    # 2) Lender and exporter open trust lines for RLUSD.
    for w, name in ((lender, "lender"), (exporter, "exporter")):
        txs.append(submit(
            TrustSet(
                account=w.address,
                limit_amount=IssuedCurrencyAmount(currency=RLUSD, issuer=issuer.address, value="100000000"),
            ),
            w, client, f"{name}: trust RLUSD",
        ))

    # 3) Issuer mints RLUSD into the lender vault.
    mint = submit(
        Payment(
            account=issuer.address,
            destination=lender.address,
            amount=IssuedCurrencyAmount(currency=RLUSD, issuer=issuer.address, value="50000"),
        ),
        issuer, client, "issuer: mint 50,000 RLUSD to vault",
    )
    txs.append(mint)

    # 4) HEADLINE: lender vault advances 48,500 RLUSD to the exporter.
    advance = submit(
        Payment(
            account=lender.address,
            destination=exporter.address,
            amount=IssuedCurrencyAmount(currency=RLUSD, issuer=issuer.address, value="48500"),
        ),
        lender, client, "advance: 48,500 RLUSD lender -> exporter",
    )
    txs.append(advance)

    out = {
        "network": "XRPL Testnet",
        "currency": "RLUSD",
        "currency_hex": RLUSD,
        "generated_at": int(time.time()),
        "accounts": {
            "issuer": {"address": issuer.address, "explorer": EXPLORER_ACCT + issuer.address},
            "lender": {"address": lender.address, "explorer": EXPLORER_ACCT + lender.address},
            "exporter": {"address": exporter.address, "explorer": EXPLORER_ACCT + exporter.address},
        },
        "headline": {
            "kind": "Invoice advance",
            "amount": "48,500",
            "currency": "RLUSD",
            "from": lender.address,
            "to": exporter.address,
            "hash": advance["hash"],
            "engine_result": advance["engine_result"],
            "validated": advance["validated"],
            "ledger_index": advance["ledger_index"],
            "explorer": advance["explorer"],
        },
        "mint": mint,
        "all_transactions": txs,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=2))
    log(f"wrote {OUT}")
    log("HEADLINE EXPLORER: " + advance["explorer"])
    print(json.dumps(out["headline"], indent=2))


if __name__ == "__main__":
    main()
