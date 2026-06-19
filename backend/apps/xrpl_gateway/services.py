"""
Thin service layer around xrpl-py.

This is the ONLY module that should talk to the XRP Ledger directly. Views,
commands, and business logic call these functions so the rest of the codebase
never needs to know about xrpl-py internals. Keep it boring and well-typed.

Network endpoints come from Django settings (Testnet by default).
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from decimal import Decimal

from django.conf import settings

from xrpl.clients import JsonRpcClient
from xrpl.models.amounts import IssuedCurrencyAmount
from xrpl.models.requests import AccountInfo, AccountLines, ServerInfo
from xrpl.models.transactions import AccountSet, AccountSetAsfFlag, Payment, TrustSet
from xrpl.transaction import submit_and_wait
from xrpl.utils import drops_to_xrp, xrp_to_drops
from xrpl.wallet import Wallet, generate_faucet_wallet


def get_client() -> JsonRpcClient:
    """Return a JSON-RPC client pointed at the configured XRPL network."""
    return JsonRpcClient(settings.XRPL_JSON_RPC_URL)


def server_info() -> dict:
    """Ledger/server status — handy for a health check against the network."""
    client = get_client()
    info = client.request(ServerInfo()).result.get("info", {})
    validated = info.get("validated_ledger", {})
    return {
        "network": settings.XRPL_NETWORK,
        "build_version": info.get("build_version"),
        "server_state": info.get("server_state"),
        "validated_ledger_index": validated.get("seq"),
        "base_fee_xrp": validated.get("base_fee_xrp"),
    }


@dataclass
class FundedWallet:
    address: str
    seed: str
    public_key: str
    balance_xrp: Decimal


def create_funded_wallet(max_attempts: int = 3) -> FundedWallet:
    """
    Create a brand-new account and fund it from the Testnet/Devnet faucet.

    Only works on test networks (there is no faucet on Mainnet). Takes a few
    seconds because it waits for the funding transaction to validate.

    The public faucet is aggressively rate-limited (HTTP 429), so we retry a
    few times with linear backoff before giving up.
    """
    client = get_client()
    last_error: Exception | None = None
    for attempt in range(max_attempts):
        try:
            wallet = generate_faucet_wallet(client)
            return FundedWallet(
                address=wallet.address,
                seed=wallet.seed,
                public_key=wallet.public_key,
                balance_xrp=xrp_balance(wallet.address),
            )
        except Exception as exc:  # transient faucet 429 / network blip
            last_error = exc
            if attempt < max_attempts - 1:
                time.sleep(2 * (attempt + 1))
    raise last_error  # type: ignore[misc]  # exhausted retries


def account_info(address: str) -> dict | None:
    """Raw account_data for an address, or None if it isn't funded/found yet."""
    client = get_client()
    response = client.request(AccountInfo(account=address, ledger_index="validated"))
    if "error" in response.result:
        return None
    return response.result["account_data"]


def xrp_balance(address: str) -> Decimal:
    """Spendable+reserved XRP balance for an address (0 if unfunded)."""
    data = account_info(address)
    if not data:
        return Decimal("0")
    return drops_to_xrp(data["Balance"])


@dataclass
class PaymentResult:
    tx_hash: str
    validated: bool
    engine_result: str
    raw: dict


def send_xrp(sender_seed: str, destination: str, amount_xrp: str | Decimal) -> PaymentResult:
    """
    Sign and submit an XRP Payment, waiting for validation.

    `submit_and_wait` autofills sequence, fee, and last_ledger_sequence and
    blocks until the transaction is validated (or fails). Amounts are in XRP
    and converted to drops internally.
    """
    client = get_client()
    wallet = Wallet.from_seed(sender_seed)
    payment = Payment(
        account=wallet.address,
        destination=destination,
        amount=xrp_to_drops(amount_xrp),
    )
    response = submit_and_wait(payment, client, wallet)
    result = response.result
    meta = result.get("meta", {})
    engine_result = meta.get("TransactionResult") if isinstance(meta, dict) else None
    return PaymentResult(
        tx_hash=result.get("hash", ""),
        validated=bool(result.get("validated")),
        engine_result=engine_result or result.get("engine_result", "unknown"),
        raw=result,
    )


# --- Issued-currency (stablecoin) operations ------------------------------------
# Used to denominate invoices in "USD" instead of XRP. On Testnet we issue our own
# token; on Mainnet this maps directly onto RLUSD. See docs/06-xrpl-recipes.md.


def enable_default_ripple(issuer_seed: str) -> dict:
    """Turn on DefaultRipple for an issuer so its tokens can move between holders."""
    client = get_client()
    issuer = Wallet.from_seed(issuer_seed)
    tx = AccountSet(account=issuer.address, set_flag=AccountSetAsfFlag.ASF_DEFAULT_RIPPLE)
    return submit_and_wait(tx, client, issuer).result


def set_trust_line(
    holder_seed: str, currency: str, issuer_address: str, limit: str = "100000000"
) -> dict:
    """Let an account hold up to `limit` of an issuer's token (required before receiving it)."""
    client = get_client()
    holder = Wallet.from_seed(holder_seed)
    tx = TrustSet(
        account=holder.address,
        limit_amount=IssuedCurrencyAmount(currency=currency, issuer=issuer_address, value=str(limit)),
    )
    return submit_and_wait(tx, client, holder).result


def send_iou(
    sender_seed: str,
    destination: str,
    currency: str,
    issuer_address: str,
    value: str | Decimal,
) -> PaymentResult:
    """
    Send an issued-currency amount. If the sender IS the issuer this mints new
    tokens; otherwise it transfers existing tokens (which ripple through the
    issuer — the issuer must have DefaultRipple enabled).
    """
    client = get_client()
    sender = Wallet.from_seed(sender_seed)
    payment = Payment(
        account=sender.address,
        destination=destination,
        amount=IssuedCurrencyAmount(currency=currency, issuer=issuer_address, value=str(value)),
    )
    response = submit_and_wait(payment, client, sender)
    result = response.result
    meta = result.get("meta", {})
    engine_result = meta.get("TransactionResult") if isinstance(meta, dict) else None
    return PaymentResult(
        tx_hash=result.get("hash", ""),
        validated=bool(result.get("validated")),
        engine_result=engine_result or result.get("engine_result", "unknown"),
        raw=result,
    )


def iou_balance(address: str, currency: str, issuer_address: str) -> Decimal:
    """Balance of a specific issued currency held by `address` (0 if no trust line)."""
    client = get_client()
    response = client.request(AccountLines(account=address))
    for line in response.result.get("lines", []):
        if line.get("currency") == currency and line.get("account") == issuer_address:
            return Decimal(line.get("balance", "0"))
    return Decimal("0")
