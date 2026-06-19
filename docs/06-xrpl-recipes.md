# 06 · XRPL Recipes

Copy-paste snippets for the common operations. Python uses `xrpl-py` (backend);
JS uses `xrpl.js` (frontend). All target Testnet. In this repo, prefer adding
backend logic to `apps/xrpl_gateway/services.py` rather than inlining.

> Reminder: amounts on the wire are **drops** (integers). Always convert with
> `xrp_to_drops` / `dropsToXrp`, and use `Decimal`/strings — never `float`.

## Connect

```python
# Python
from xrpl.clients import JsonRpcClient
client = JsonRpcClient("https://s.altnet.rippletest.net:51234")
```

```ts
// TypeScript
import { Client } from "xrpl";
const client = new Client("wss://s.altnet.rippletest.net:51233");
await client.connect();
// ... do work ...
await client.disconnect();
```

## Create & fund a Testnet wallet

```python
from xrpl.wallet import generate_faucet_wallet
wallet = generate_faucet_wallet(client)   # waits for funding to validate
print(wallet.address)      # r...
print(wallet.seed)         # s...  (secret — Testnet only)
```

## Check a balance

```python
from xrpl.models.requests import AccountInfo
from xrpl.utils import drops_to_xrp

resp = client.request(AccountInfo(account=address, ledger_index="validated"))
if "error" not in resp.result:
    print(drops_to_xrp(resp.result["account_data"]["Balance"]))
```

```ts
import { dropsToXrp } from "xrpl";
const res = await client.request({
  command: "account_info", account: address, ledger_index: "validated",
});
console.log(dropsToXrp(res.result.account_data.Balance));
```

## Send XRP

```python
from xrpl.models.transactions import Payment
from xrpl.transaction import submit_and_wait
from xrpl.utils import xrp_to_drops
from xrpl.wallet import Wallet

sender = Wallet.from_seed(seed)
tx = Payment(account=sender.address, destination=dest, amount=xrp_to_drops("10"))
result = submit_and_wait(tx, client, sender).result   # autofills fee/seq, waits for validation
print(result["hash"], result["meta"]["TransactionResult"])  # ... tesSUCCESS
```

## Trust line + RLUSD (issued tokens)

To **hold** any issued token (including RLUSD) you first set a trust line to its
issuer. A token is `(currency, issuer)`.

```python
from xrpl.models.transactions import TrustSet
from xrpl.models.amounts import IssuedCurrencyAmount
from xrpl.transaction import submit_and_wait

# Currency codes >3 chars (like "RLUSD") must be 40-char hex, not ASCII:
#   "RLUSD" -> "524C555344" right-padded with zeros to length 40
RLUSD = "524C555344000000000000000000000000000000"
ISSUER = "r..."   # current Testnet RLUSD issuer — get from Ripple's RLUSD docs

trust = TrustSet(
    account=holder.address,
    limit_amount=IssuedCurrencyAmount(currency=RLUSD, issuer=ISSUER, value="1000000"),
)
submit_and_wait(trust, client, holder)
```

Then send the token like XRP, but with an `IssuedCurrencyAmount`:

```python
from xrpl.models.transactions import Payment
tx = Payment(
    account=sender.address,
    destination=dest,
    amount=IssuedCurrencyAmount(currency=RLUSD, issuer=ISSUER, value="250.00"),
)
submit_and_wait(tx, client, sender)
```

> The exact Testnet RLUSD issuer address + faucet flow live in Ripple's RLUSD
> documentation — grab the current value rather than hardcoding a stale one.

## Escrow (time-locked release — great for invoice repayment)

```python
import datetime
from xrpl.models.transactions import EscrowCreate, EscrowFinish
from xrpl.utils import xrp_to_drops, datetime_to_ripple_time
from xrpl.transaction import submit_and_wait

release_at = datetime_to_ripple_time(
    datetime.datetime.now() + datetime.timedelta(minutes=2)
)
create = EscrowCreate(
    account=payer.address,
    destination=payee_address,
    amount=xrp_to_drops("20"),
    finish_after=release_at,
)
created = submit_and_wait(create, client, payer).result
offer_sequence = created["tx_json"]["Sequence"]   # needed to finish

# ...after release_at passes, anyone can finish it:
finish = EscrowFinish(
    account=payer.address,
    owner=payer.address,
    offer_sequence=offer_sequence,
)
submit_and_wait(finish, client, payer)
```

## Listen to the ledger (live updates → Postgres)

Django isn't async-first, so run this as a standalone worker / management command
rather than inside a request.

```python
import asyncio
from xrpl.asyncio.clients import AsyncWebsocketClient
from xrpl.models.requests import Subscribe

async def watch(address: str):
    async with AsyncWebsocketClient("wss://s.altnet.rippletest.net:51233") as client:
        await client.send(Subscribe(accounts=[address]))
        async for msg in client:
            if msg.get("type") == "transaction" and msg.get("validated"):
                # persist to Postgres here (update Invoice/Payment status, etc.)
                print("tx:", msg["transaction"]["hash"])

asyncio.run(watch("r..."))
```

## Xaman (non-custodial signing) — optional

For "users bring their own wallet" flows, don't hold seeds — create a sign
request and let the user approve on their phone.

```ts
import { XummSdk } from "xumm-sdk";          // npm i xumm-sdk
const xumm = new XummSdk(API_KEY, API_SECRET);

const { uuid, next } = await xumm.payload.create({
  txjson: { TransactionType: "Payment", Destination: dest, Amount: "10000000" },
});
// Show `next.always` as a QR / deep link; poll `xumm.payload.get(uuid)` until
// `meta.resolved` — then the user has signed and the tx is on-ledger.
```

---

Full reference: **https://xrpl.org** · `xrpl-py`: https://github.com/XRPLF/xrpl-py
· `xrpl.js`: https://js.xrpl.org · Explorer: https://testnet.xrpl.org
