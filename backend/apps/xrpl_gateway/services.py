"""
Thin service layer around xrpl-py.

This is the ONLY module that should talk to the XRP Ledger directly. Views,
commands, and business logic call these functions so the rest of the codebase
never needs to know about xrpl-py internals. Keep it boring and well-typed.

Network endpoints come from Django settings (Testnet by default).
"""
from __future__ import annotations

import hashlib
import os
import time
from dataclasses import dataclass
from decimal import Decimal

from django.conf import settings

from xrpl.clients import JsonRpcClient
from xrpl.models.amounts import IssuedCurrencyAmount, MPTAmount
from xrpl.models.currencies import IssuedCurrency
from xrpl.models.requests import (
    AccountInfo,
    AccountLines,
    AccountObjects,
    AccountObjectType,
    AMMInfo,
    LedgerEntry,
    ServerInfo,
    ServerState,
)
from xrpl.models.transactions import (
    AccountSet,
    AccountSetAsfFlag,
    AMMCreate,
    CredentialAccept,
    CredentialCreate,
    EscrowCancel,
    EscrowCreate,
    EscrowFinish,
    LoanBrokerCoverDeposit,
    LoanBrokerCoverWithdraw,
    LoanBrokerSet,
    LoanPay,
    LoanSet,
    MPTokenAuthorize,
    MPTokenIssuanceCreate,
    MPTokenIssuanceCreateFlag,
    Payment,
    TrustSet,
    VaultCreate,
    VaultDeposit,
    VaultWithdraw,
)
from xrpl.models.transactions.loan_set import LoanSetFlag
from xrpl.models.transactions.payment import PaymentFlag
from xrpl.models.transactions.vault_create import WithdrawalPolicy
from xrpl.transaction import autofill, sign, submit_and_wait
from xrpl.transaction.counterparty_signer import sign_loan_set_by_counterparty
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
    holder_seed: str, currency: str, issuer_address: str, limit: str = "1000000000000"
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


# ==============================================================================
# DeFi primitives — the parts that make this more than "fast payments".
#
#   FX        : a real on-chain AMM (XLS-30) swaps USD <-> MXN atomically.
#   Vault     : XLS-65 Single-Asset Vault is the lender liquidity pool.
#   Lending   : XLS-66 Lending Protocol originates the invoice advance as a loan
#               drawn from that pool, backed by first-loss cover capital.
#
# All three amendments are live on Devnet. Proven end-to-end before this code was
# written (see git history / the PoC). Keep every ledger call inside this module.
# ==============================================================================


@dataclass
class TxResult:
    """Generic validated-transaction result, with optional created-object id."""

    tx_hash: str
    validated: bool
    engine_result: str
    raw: dict
    created_id: str | None = None       # CreatedNode index (vault/broker/loan)
    delivered: str | None = None        # delivered_amount value (cross-currency)
    sequence: int | None = None         # tx Sequence (an escrow is referenced by it)


def _result(response, created_type: str | None = None) -> TxResult:
    result = response.result
    meta = result.get("meta") if isinstance(result.get("meta"), dict) else {}
    meta = meta or {}
    created_id = None
    if created_type:
        for node in meta.get("AffectedNodes", []):
            created = node.get("CreatedNode")
            if created and created.get("LedgerEntryType") == created_type:
                created_id = created.get("LedgerIndex")
                break
    delivered = None
    da = meta.get("delivered_amount")
    if isinstance(da, dict):
        delivered = da.get("value")
    elif isinstance(da, str):
        delivered = da
    sequence = result.get("Sequence")
    if sequence is None:
        sequence = (result.get("tx_json") or {}).get("Sequence")
    return TxResult(
        tx_hash=result.get("hash", ""),
        validated=bool(result.get("validated")),
        engine_result=meta.get("TransactionResult") or result.get("engine_result", "unknown"),
        raw=result,
        created_id=created_id,
        delivered=delivered,
        sequence=sequence,
    )


def _submit(tx, wallet: Wallet, created_type: str | None = None) -> TxResult:
    """Sign with one wallet, submit, wait for validation, return a TxResult."""
    return _result(submit_and_wait(tx, get_client(), wallet), created_type)


def _iou(currency: str, issuer: str, value) -> IssuedCurrencyAmount:
    return IssuedCurrencyAmount(currency=currency, issuer=issuer, value=str(value))


def ledger_object(index: str) -> dict | None:
    """Read any ledger object by its index (vault/loan/broker id), validated ledger."""
    resp = get_client().request(LedgerEntry(index=index, ledger_index="validated"))
    if "error" in resp.result:
        return None
    return resp.result.get("node")


# --- FX via AMM (XLS-30) --------------------------------------------------------


def create_amm(
    mm_seed: str,
    issuer: str,
    base_currency: str,
    base_value,
    quote_currency: str,
    quote_value,
    trading_fee: int = 500,
) -> TxResult:
    """
    Create a two-token AMM — the on-chain FX pool. The creator must already hold
    both tokens. `trading_fee` is in units of 1/100,000 (500 = 0.5%). AMMCreate
    costs one owner-reserve increment, so we set the fee explicitly.
    """
    client = get_client()
    mm = Wallet.from_seed(mm_seed)
    reserve_inc = client.request(ServerState()).result["state"]["validated_ledger"]["reserve_inc"]
    tx = AMMCreate(
        account=mm.address,
        amount=_iou(base_currency, issuer, base_value),
        amount2=_iou(quote_currency, issuer, quote_value),
        trading_fee=trading_fee,
        fee=str(reserve_inc),
    )
    return _result(submit_and_wait(tx, client, mm))


def amm_info(issuer: str, base_currency: str, quote_currency: str) -> dict | None:
    """Live AMM reserves + mid price for a same-issuer token pair (None if no pool)."""
    resp = get_client().request(
        AMMInfo(
            asset=IssuedCurrency(currency=base_currency, issuer=issuer),
            asset2=IssuedCurrency(currency=quote_currency, issuer=issuer),
        )
    )
    if "error" in resp.result:
        return None
    amm = resp.result.get("amm", {})

    def _cur(x):
        return x["currency"] if isinstance(x, dict) else "XRP"

    def _val(x):
        return Decimal(x["value"]) if isinstance(x, dict) else drops_to_xrp(x)

    by_cur = {}
    for key in ("amount", "amount2"):
        amt = amm.get(key)
        if amt is not None:
            by_cur[_cur(amt)] = _val(amt)

    base = by_cur.get(base_currency, Decimal("0"))
    quote = by_cur.get(quote_currency, Decimal("0"))
    mid = (quote / base).quantize(Decimal("0.000001")) if base else Decimal("0")
    return {
        "base_currency": base_currency,
        "quote_currency": quote_currency,
        "base_reserve": str(base),
        "quote_reserve": str(quote),
        "mid_price": str(mid),  # quote per 1 base (e.g. MXN per USD)
        "trading_fee": amm.get("trading_fee"),
    }


def convert_currency(
    holder_seed: str,
    issuer: str,
    spend_currency: str,
    spend_max,
    deliver_currency: str,
) -> TxResult:
    """
    Convert one issued currency to another through the AMM (a cross-currency
    payment to self). Spends up to `spend_max` of `spend_currency` and delivers as
    much `deliver_currency` as that buys. `TxResult.delivered` holds the amount
    actually received.
    """
    client = get_client()
    holder = Wallet.from_seed(holder_seed)
    tx = Payment(
        account=holder.address,
        destination=holder.address,
        amount=_iou(deliver_currency, issuer, "999999999999"),  # ceiling; partial pays the real amount
        send_max=_iou(spend_currency, issuer, spend_max),
        flags=PaymentFlag.TF_PARTIAL_PAYMENT,
    )
    return _result(submit_and_wait(tx, client, holder))


# --- Lender liquidity pool: Single-Asset Vault (XLS-65) -------------------------


def create_vault(owner_seed: str, asset_currency: str, issuer: str, data: str | None = None) -> TxResult:
    """Create a vault holding a single asset (our USD token). Returns vault id in created_id."""
    owner = Wallet.from_seed(owner_seed)
    tx = VaultCreate(
        account=owner.address,
        asset=IssuedCurrency(currency=asset_currency, issuer=issuer),
        withdrawal_policy=WithdrawalPolicy.VAULT_STRATEGY_FIRST_COME_FIRST_SERVE,
        data=data,
    )
    return _submit(tx, owner, created_type="Vault")


def vault_deposit(depositor_seed: str, vault_id: str, currency: str, issuer: str, value) -> TxResult:
    """A lender deposits the vault asset and receives vault shares (MPT)."""
    depositor = Wallet.from_seed(depositor_seed)
    tx = VaultDeposit(account=depositor.address, vault_id=vault_id, amount=_iou(currency, issuer, value))
    return _submit(tx, depositor)


def vault_withdraw(depositor_seed: str, vault_id: str, currency: str, issuer: str, value) -> TxResult:
    """A lender redeems shares back to the underlying asset."""
    depositor = Wallet.from_seed(depositor_seed)
    tx = VaultWithdraw(account=depositor.address, vault_id=vault_id, amount=_iou(currency, issuer, value))
    return _submit(tx, depositor)


def vault_info(vault_id: str) -> dict | None:
    """Vault state: total/available assets + the raw ledger node (field names vary)."""
    node = ledger_object(vault_id)
    if not node:
        return None

    def _amt(x):
        return x.get("value") if isinstance(x, dict) else x

    return {
        "vault_id": vault_id,
        "asset": node.get("Asset"),
        "assets_total": _amt(node.get("AssetsTotal") or node.get("AssetTotal")),
        "assets_available": _amt(node.get("AssetsAvailable") or node.get("AssetAvailable")),
        "shares_id": node.get("ShareMPTID") or node.get("MPTokenIssuanceID"),
        "raw": node,
    }


# --- Invoice advance as a loan: Lending Protocol (XLS-66) -----------------------


def create_loan_broker(
    owner_seed: str,
    vault_id: str,
    management_fee_rate: int = 2000,     # 2%   (1/10 bps)
    debt_maximum: str = "100000000",
    cover_rate_minimum: int = 5000,      # 5%
    cover_rate_liquidation: int = 2000,  # 2%
    data: str | None = None,
) -> TxResult:
    """Attach a loan broker to a vault. Returns the loan-broker id in created_id."""
    owner = Wallet.from_seed(owner_seed)
    tx = LoanBrokerSet(
        account=owner.address,
        vault_id=vault_id,
        management_fee_rate=management_fee_rate,
        debt_maximum=debt_maximum,
        cover_rate_minimum=cover_rate_minimum,
        cover_rate_liquidation=cover_rate_liquidation,
        data=data,
    )
    return _submit(tx, owner, created_type="LoanBroker")


def loan_broker_cover_deposit(owner_seed: str, broker_id: str, currency: str, issuer: str, value) -> TxResult:
    """Post first-loss cover capital that absorbs initial defaults before lenders."""
    owner = Wallet.from_seed(owner_seed)
    tx = LoanBrokerCoverDeposit(account=owner.address, loan_broker_id=broker_id, amount=_iou(currency, issuer, value))
    return _submit(tx, owner)


def loan_broker_cover_withdraw(
    owner_seed: str, broker_id: str, currency: str, issuer: str, value, destination: str | None = None
) -> TxResult:
    """
    Pull first-loss cover back out of the broker (only the slice not currently
    pledged against outstanding debt). Used to (a) return junior capital on
    redemption and (b) physically move an absorbed loss out of the cover pocket so
    the junior tranche — not the senior lenders — eats it.
    """
    owner = Wallet.from_seed(owner_seed)
    tx = LoanBrokerCoverWithdraw(
        account=owner.address,
        loan_broker_id=broker_id,
        amount=_iou(currency, issuer, value),
        destination=destination,
    )
    return _submit(tx, owner)


def create_loan(
    broker_seed: str,
    counterparty_seed: str,
    broker_id: str,
    principal,
    interest_rate: int = 10000,        # 10% annualized (1/10 bps)
    payment_total: int = 1,            # single bullet repayment at maturity
    payment_interval: int = 2592000,   # 30 days (seconds)
    grace_period: int = 604800,        # 7 days
    data: str | None = None,
) -> TxResult:
    """
    Originate a loan from the broker's vault to a counterparty (the borrower). The
    principal is disbursed to the borrower on validation. Two-party signed: the
    broker signs first, then the borrower co-signs (sign_loan_set_by_counterparty).
    Returns the loan id in created_id.
    """
    client = get_client()
    broker = Wallet.from_seed(broker_seed)
    borrower = Wallet.from_seed(counterparty_seed)
    loan = LoanSet(
        account=broker.address,
        loan_broker_id=broker_id,
        counterparty=borrower.address,
        principal_requested=str(principal),
        interest_rate=interest_rate,
        payment_total=payment_total,
        payment_interval=payment_interval,
        grace_period=grace_period,
        data=data,
        # Allow paying slightly over the exact outstanding so a one-shot repayment
        # can fully close the loan without a tecINSUFFICIENT_PAYMENT on rounding.
        flags=LoanSetFlag.TF_LOAN_OVER_PAYMENT,
    )
    signed = sign(autofill(loan, client), broker)          # first party = broker
    countersigned = sign_loan_set_by_counterparty(borrower, signed)  # borrower co-signs
    return _result(submit_and_wait(countersigned.tx, client), created_type="Loan")


def loan_pay(payer_seed: str, loan_id: str, currency: str, issuer: str, value) -> TxResult:
    """Make a payment against a loan (principal + interest) — repays the pool."""
    payer = Wallet.from_seed(payer_seed)
    tx = LoanPay(account=payer.address, loan_id=loan_id, amount=_iou(currency, issuer, value))
    return _submit(tx, payer)


def loan_info(loan_id: str) -> dict | None:
    """Raw loan ledger object (outstanding principal, interest, due date, etc.)."""
    return ledger_object(loan_id)


def loan_broker_info(broker_id: str) -> dict | None:
    """Raw loan-broker ledger object (debt total, cover available, etc.)."""
    return ledger_object(broker_id)


# ==============================================================================
# On-chain KYC — XRPL Credentials amendment (XLS-70).
#
# An issuer attests an exporter has passed KYC by writing a Credential to the
# ledger; the exporter then accepts it. The credential is a public, verifiable
# on-ledger object — anyone (lenders, the pool, a counterparty) can check it
# without trusting our database. Additive: the finance/settle/pool flow is
# unchanged. The amendment is live on Devnet (verified via the `feature` method).
#
# Credential type strings must be HEX (ASCII→hex) on the ledger, just like
# issued-currency codes >3 chars (see docs/06-xrpl-recipes.md).
# ==============================================================================


def _credential_type_hex(credential_type: str) -> str:
    """Encode a credential type string to upper-case hex for the ledger."""
    return credential_type.encode("utf-8").hex().upper()


def issue_credential(
    issuer_seed: str, subject_address: str, credential_type: str = "EXPORTER_KYC"
) -> TxResult:
    """Issuer attests KYC for a subject by writing a Credential (issuer signs)."""
    issuer = Wallet.from_seed(issuer_seed)
    tx = CredentialCreate(
        account=issuer.address,
        subject=subject_address,
        credential_type=_credential_type_hex(credential_type),
    )
    return _submit(tx, issuer)


def accept_credential(
    subject_seed: str, issuer_address: str, credential_type: str = "EXPORTER_KYC"
) -> TxResult:
    """Subject accepts a credential an issuer wrote for them (subject signs)."""
    subject = Wallet.from_seed(subject_seed)
    tx = CredentialAccept(
        account=subject.address,
        issuer=issuer_address,
        credential_type=_credential_type_hex(credential_type),
    )
    return _submit(tx, subject)


def has_credential(
    subject_address: str, issuer_address: str, credential_type: str = "EXPORTER_KYC"
) -> dict:
    """
    Read the subject's on-ledger credential objects and report whether a matching,
    *accepted* credential from `issuer_address` exists. An unaccepted credential
    carries the lsfAccepted (0x00010000) flag unset, so we require it to be set.
    """
    want_type = _credential_type_hex(credential_type)
    resp = get_client().request(
        AccountObjects(
            account=subject_address,
            type=AccountObjectType.CREDENTIAL,
            ledger_index="validated",
        )
    )
    if "error" in resp.result:
        return {"verified": False, "type": credential_type, "issuer": issuer_address}

    LSF_ACCEPTED = 0x00010000  # credential has been accepted by the subject
    for obj in resp.result.get("account_objects", []):
        accepted = bool(obj.get("Flags", 0) & LSF_ACCEPTED)
        if (
            obj.get("Issuer") == issuer_address
            and obj.get("CredentialType") == want_type
            and accepted
        ):
            return {"verified": True, "type": credential_type, "issuer": issuer_address}
    return {"verified": False, "type": credential_type, "issuer": issuer_address}


# ==============================================================================
# Tokenized tranches — Multi-Purpose Tokens (XLS-33).
#
# The structured product splits the pool into a waterfall. The SENIOR tranche is
# already tokenized for free: vault depositors receive the XLS-65 share MPT. This
# section tokenizes the JUNIOR (first-loss / equity) tranche as its own MPT so it
# is a real, transferable, on-chain claim — not a database row. The fund manager
# (broker) issues it; junior LPs opt in and hold it; their underlying USD is what
# sits in the XLS-66 broker cover as first-loss capital.
#
# MPT amounts are integers (no trust line, no decimals): we mint 1 junior token
# per 1 USD of committed first-loss capital, so balances read straight as dollars.
# XLS-33 is live on Devnet (the vault already mints share MPTs).
# ==============================================================================


def create_mpt_issuance(
    issuer_seed: str,
    *,
    asset_scale: int = 0,
    maximum_amount: str | None = "9999999999999999",
    transfer_fee: int = 0,
    metadata: str | None = None,
    can_transfer: bool = True,
    can_escrow: bool = True,
    can_clawback: bool = True,
) -> TxResult:
    """
    Create a Multi-Purpose Token *class* (e.g. the junior tranche share). Returns
    the MPTokenIssuanceID in `created_id` — that id is what every later mint /
    transfer / balance read uses. `metadata` is hex-encoded if given.
    """
    issuer = Wallet.from_seed(issuer_seed)
    flags = 0
    if can_transfer:
        flags |= MPTokenIssuanceCreateFlag.TF_MPT_CAN_TRANSFER
    if can_escrow:
        flags |= MPTokenIssuanceCreateFlag.TF_MPT_CAN_ESCROW
    if can_clawback:
        flags |= MPTokenIssuanceCreateFlag.TF_MPT_CAN_CLAWBACK
    tx = MPTokenIssuanceCreate(
        account=issuer.address,
        asset_scale=asset_scale,
        maximum_amount=maximum_amount,
        transfer_fee=transfer_fee if can_transfer else 0,
        mptoken_metadata=metadata,
        flags=flags,
    )
    res = _submit(tx, issuer)
    # The issuance id is surfaced directly in transaction metadata.
    meta = res.raw.get("meta") if isinstance(res.raw.get("meta"), dict) else {}
    if meta and meta.get("mpt_issuance_id"):
        res.created_id = meta["mpt_issuance_id"]
    return res


def authorize_mpt(holder_seed: str, issuance_id: str) -> TxResult:
    """Holder opts in to an MPT issuance (the MPT analogue of a trust line)."""
    holder = Wallet.from_seed(holder_seed)
    tx = MPTokenAuthorize(account=holder.address, mptoken_issuance_id=issuance_id)
    return _submit(tx, holder)


def send_mpt(sender_seed: str, destination: str, issuance_id: str, value: str | int) -> PaymentResult:
    """
    Send an MPT amount. If the sender is the issuer this mints new tokens; the
    holder must have opted in (authorize_mpt) first.
    """
    client = get_client()
    sender = Wallet.from_seed(sender_seed)
    payment = Payment(
        account=sender.address,
        destination=destination,
        amount=MPTAmount(mpt_issuance_id=issuance_id, value=str(value)),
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


def mpt_balance(address: str, issuance_id: str) -> Decimal:
    """Holder's balance of a specific MPT issuance (0 if not opted in)."""
    resp = get_client().request(
        AccountObjects(account=address, type=AccountObjectType.MPTOKEN, ledger_index="validated")
    )
    if "error" in resp.result:
        return Decimal("0")
    for obj in resp.result.get("account_objects", []):
        if obj.get("MPTokenIssuanceID") == issuance_id:
            return Decimal(str(obj.get("MPTAmount", "0")))
    return Decimal("0")


def mpt_issuance_info(issuer_address: str, issuance_id: str) -> dict | None:
    """
    Issuance-level state: total tokens outstanding (how much junior capital has
    been tokenized) and holder count, read from the issuer's MPT_ISSUANCE object.
    """
    resp = get_client().request(
        AccountObjects(account=issuer_address, type=AccountObjectType.MPT_ISSUANCE, ledger_index="validated")
    )
    if "error" in resp.result:
        return None
    for obj in resp.result.get("account_objects", []):
        if obj.get("mpt_issuance_id") == issuance_id or obj.get("MPTokenIssuanceID") == issuance_id:
            return {
                "issuance_id": issuance_id,
                "outstanding": str(obj.get("OutstandingAmount", "0")),
                "maximum": str(obj.get("MaximumAmount", "0")),
                "asset_scale": obj.get("AssetScale", 0),
                "raw": obj,
            }
    return None


# ==============================================================================
# Tokenized receivables + fractional collateral — MPT shares in Escrow.
#
# Instead of handing the whole invoice to the lender, the originator tokenizes the
# receivable into N shares (its own MPT) and ESCROWS only a fraction of them as
# collateral — keeping the rest as retained interest (skin in the game, expressed
# as shares rather than a holdback %). The escrow is conditional:
#   * default → the lender reveals the fulfillment and FINISHES the escrow,
#               claiming the pledged shares (takes the collateral).
#   * repay   → after the maturity (cancel_after), the originator CANCELS the
#               escrow and reclaims the pledged shares (collateral released).
# MPT-in-escrow requires the issuance to carry TF_MPT_CAN_ESCROW. All of this is
# live on Devnet (smoke-tested end-to-end).
#
# Crypto-condition: a standard PREIMAGE-SHA-256 (RFC-8230 / XRPL escrow). We hand-
# roll the tiny DER encoding so there is no extra dependency. The backend holds the
# fulfillment off-ledger and only reveals it on a real default.
# ==============================================================================

_RIPPLE_EPOCH = 946684800  # seconds between the Unix and Ripple epochs (2000-01-01)


def make_condition() -> tuple[str, str]:
    """
    Generate a PREIMAGE-SHA-256 (condition, fulfillment) pair for an escrow.
    `condition` is published on-ledger at create + finish; `fulfillment` is the
    secret that unlocks it — keep it off-ledger until you mean to claim.
    """
    preimage = os.urandom(32)
    digest = hashlib.sha256(preimage).digest()
    condition = (bytes([0xA0, 0x25, 0x80, 0x20]) + digest + bytes([0x81, 0x01, 0x20])).hex().upper()
    fulfillment = (bytes([0xA0, 0x22, 0x80, 0x20]) + preimage).hex().upper()
    return condition, fulfillment


def ripple_time_from_now(seconds: int) -> int:
    """A Ripple-epoch timestamp `seconds` into the future (for finish/cancel_after)."""
    return int(time.time()) - _RIPPLE_EPOCH + seconds


def create_invoice_token(
    issuer_seed: str,
    holder_address: str,
    holder_seed: str,
    total_shares: int,
    metadata: str | None = None,
) -> TxResult:
    """
    Tokenize one receivable into `total_shares` fungible shares (its own MPT) and
    mint all of them to the holder (the originator/exporter). The issuance allows
    escrow + transfer so the shares can be pledged. Returns the issuance id in
    `created_id`.
    """
    issuer = Wallet.from_seed(issuer_seed)
    flags = MPTokenIssuanceCreateFlag.TF_MPT_CAN_ESCROW | MPTokenIssuanceCreateFlag.TF_MPT_CAN_TRANSFER
    tx = MPTokenIssuanceCreate(
        account=issuer.address,
        asset_scale=0,
        maximum_amount=str(total_shares),
        mptoken_metadata=metadata,
        flags=flags,
    )
    res = _submit(tx, issuer)
    meta = res.raw.get("meta") if isinstance(res.raw.get("meta"), dict) else {}
    issuance_id = meta.get("mpt_issuance_id") if meta else None
    if not issuance_id:
        return res
    res.created_id = issuance_id
    # Holder opts in, issuer mints every share to the holder.
    authorize_mpt(holder_seed, issuance_id)
    send_mpt(issuer_seed, holder_address, issuance_id, total_shares)
    return res


def escrow_mpt(
    owner_seed: str,
    destination_address: str,
    issuance_id: str,
    shares: int,
    condition: str,
    cancel_after_seconds: int = 3600,
) -> TxResult:
    """
    Lock `shares` of an MPT from the owner into a conditional escrow payable to
    `destination`. The owner keeps every share not escrowed. `TxResult.sequence`
    is the escrow's reference (needed to finish/cancel it). The destination must
    have opted into the MPT issuance to receive the shares on finish.

    `cancel_after_seconds` must be comfortably ahead of the ledger close time — a
    window under ~30s is rejected with tecNO_PERMISSION; 60s is a safe floor. In
    production this is the invoice maturity.
    """
    owner = Wallet.from_seed(owner_seed)
    tx = EscrowCreate(
        account=owner.address,
        amount=MPTAmount(mpt_issuance_id=issuance_id, value=str(shares)),
        destination=destination_address,
        condition=condition,
        cancel_after=ripple_time_from_now(cancel_after_seconds),
    )
    return _submit(tx, owner)


def finish_mpt_escrow(
    submitter_seed: str, owner_address: str, offer_sequence: int, condition: str, fulfillment: str
) -> TxResult:
    """Reveal the fulfillment and release the escrowed shares to the destination
    (the default / claim-the-collateral path). Anyone can submit it once they hold
    the fulfillment — in this product, the lender/originator."""
    submitter = Wallet.from_seed(submitter_seed)
    tx = EscrowFinish(
        account=submitter.address,
        owner=owner_address,
        offer_sequence=offer_sequence,
        condition=condition,
        fulfillment=fulfillment,
    )
    return _submit(tx, submitter)


def cancel_mpt_escrow(submitter_seed: str, owner_address: str, offer_sequence: int) -> TxResult:
    """Return the escrowed shares to the owner after `cancel_after` (the repay /
    release-the-collateral path). Cancel ignores the condition."""
    submitter = Wallet.from_seed(submitter_seed)
    tx = EscrowCancel(account=submitter.address, owner=owner_address, offer_sequence=offer_sequence)
    return _submit(tx, submitter)
