"""Typed domain model + state machines for the fiat-orchestration framework.

This module is intentionally framework-agnostic (no Django, no I/O). It defines:
  - Money (Decimal + currency)
  - the aggregates: VirtualAccount, PaymentIntent, Settlement, LedgerEntry,
    WebhookEvent, OutboxRecord, AuditEvent
  - the enums + explicit allowed-transition maps (state machines)

REGULATED BOUNDARY (read me):
  We never custody fiat and never issue IBANs. A licensed partner (AMINA / a
  BaaS/EMI) holds client funds, runs KYC/KYB, and issues the vIBAN. Everything
  here is *orchestration state* — mappings, reconciliation, and a double-entry
  mirror ledger. The DB rows below are our record of truth about the partner's
  and the chain's balances; they are not the custody of either.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from enum import Enum
from typing import Optional


# --------------------------------------------------------------------------- #
#  Money
# --------------------------------------------------------------------------- #
class Currency(str, Enum):
    USD = "USD"          # fiat (buyer side)
    MXN = "MXN"          # fiat (exporter payout, SPEI)
    RLUSD = "RLUSD"      # on-chain regulated USD stablecoin
    MXNB = "MXNB"        # on-chain regulated MXN stablecoin (Bitso)


@dataclass(frozen=True, slots=True)
class Money:
    amount: Decimal
    currency: Currency

    def __post_init__(self) -> None:
        if not isinstance(self.amount, Decimal):
            object.__setattr__(self, "amount", Decimal(str(self.amount)))
        if self.amount < 0:
            raise ValueError("Money.amount must be non-negative")

    def __str__(self) -> str:  # pragma: no cover - cosmetic
        return f"{self.amount:.2f} {self.currency.value}"


# --------------------------------------------------------------------------- #
#  Status enums
# --------------------------------------------------------------------------- #
class VAccountStatus(str, Enum):
    REQUESTED = "REQUESTED"      # we asked the partner for a vIBAN
    ALLOCATED = "ALLOCATED"      # partner returned an account number
    CLOSED = "CLOSED"            # lifecycle complete, account retired


class IntentStatus(str, Enum):
    AWAITING_FUNDS = "AWAITING_FUNDS"
    FUNDS_RECEIVED = "FUNDS_RECEIVED"   # webhook landed, not yet reconciled
    RECONCILED = "RECONCILED"           # amount matched expected (within tolerance)
    EXCEPTION = "EXCEPTION"             # under/over/unmatched -> manual review
    SETTLING = "SETTLING"               # on-chain leg in progress
    SETTLED = "SETTLED"                 # RLUSD/MXNB settled, vault repaid
    PAYING_OUT = "PAYING_OUT"
    PAID_OUT = "PAID_OUT"               # terminal (happy path)


class SettlementLeg(str, Enum):
    FIAT_TO_RLUSD = "FIAT_TO_RLUSD"     # partner ramp: USD -> RLUSD
    RLUSD_TO_MXNB = "RLUSD_TO_MXNB"     # XRPL DEX / Bitso: RLUSD -> MXNB


class SettlementStatus(str, Enum):
    PENDING = "PENDING"
    SUBMITTED = "SUBMITTED"
    CONFIRMED = "CONFIRMED"
    FAILED = "FAILED"


class LedgerDirection(str, Enum):
    DEBIT = "DEBIT"
    CREDIT = "CREDIT"


class LedgerAccount(str, Enum):
    # External clearing (money entering/leaving our orchestration perimeter)
    EXTERNAL_BUYER = "EXTERNAL_BUYER"
    EXTERNAL_EXPORTER = "EXTERNAL_EXPORTER"
    # Balances we *mirror* (custody is the partner's / the chain's)
    PARTNER_FIAT_CLEARING = "PARTNER_FIAT_CLEARING"   # fiat at partner vs our vIBANs
    ONCHAIN_RLUSD = "ONCHAIN_RLUSD"
    ONCHAIN_MXNB = "ONCHAIN_MXNB"
    FX_POSITION = "FX_POSITION"                       # bridges currencies on a conversion
    FEES_INCOME = "FEES_INCOME"
    SUSPENSE = "SUSPENSE"                             # unmatched / exception parking


class OutboxStatus(str, Enum):
    PENDING = "PENDING"
    DISPATCHED = "DISPATCHED"
    DONE = "DONE"
    FAILED = "FAILED"


class OutboxAction(str, Enum):
    SETTLE = "SETTLE"      # fire the on-chain conversion + vault repay
    PAYOUT = "PAYOUT"      # pay the exporter's local account


# --------------------------------------------------------------------------- #
#  State machines (explicit allowed transitions)
# --------------------------------------------------------------------------- #
class StateTransitionError(RuntimeError):
    """Raised when an illegal state transition is attempted."""


_VACCOUNT_TX = {
    VAccountStatus.REQUESTED: {VAccountStatus.ALLOCATED},
    VAccountStatus.ALLOCATED: {VAccountStatus.CLOSED},
    VAccountStatus.CLOSED: set(),
}

_INTENT_TX = {
    IntentStatus.AWAITING_FUNDS: {IntentStatus.FUNDS_RECEIVED},
    IntentStatus.FUNDS_RECEIVED: {IntentStatus.RECONCILED, IntentStatus.EXCEPTION},
    IntentStatus.EXCEPTION: {IntentStatus.RECONCILED, IntentStatus.FUNDS_RECEIVED},
    IntentStatus.RECONCILED: {IntentStatus.SETTLING},
    IntentStatus.SETTLING: {IntentStatus.SETTLED, IntentStatus.EXCEPTION},
    IntentStatus.SETTLED: {IntentStatus.PAYING_OUT},
    IntentStatus.PAYING_OUT: {IntentStatus.PAID_OUT, IntentStatus.EXCEPTION},
    IntentStatus.PAID_OUT: set(),
}

_SETTLEMENT_TX = {
    SettlementStatus.PENDING: {SettlementStatus.SUBMITTED, SettlementStatus.FAILED},
    SettlementStatus.SUBMITTED: {SettlementStatus.CONFIRMED, SettlementStatus.FAILED},
    SettlementStatus.FAILED: {SettlementStatus.SUBMITTED},   # retry
    SettlementStatus.CONFIRMED: set(),
}

_OUTBOX_TX = {
    OutboxStatus.PENDING: {OutboxStatus.DISPATCHED},
    OutboxStatus.DISPATCHED: {OutboxStatus.DONE, OutboxStatus.FAILED},
    OutboxStatus.FAILED: {OutboxStatus.PENDING},            # retry
    OutboxStatus.DONE: set(),
}

_MACHINES = {
    VAccountStatus: _VACCOUNT_TX,
    IntentStatus: _INTENT_TX,
    SettlementStatus: _SETTLEMENT_TX,
    OutboxStatus: _OUTBOX_TX,
}


def assert_transition(current: Enum, target: Enum) -> None:
    """Raise StateTransitionError unless current -> target is allowed."""
    machine = _MACHINES.get(type(current))
    if machine is None:
        raise StateTransitionError(f"No state machine for {type(current).__name__}")
    if target not in machine.get(current, set()):
        raise StateTransitionError(
            f"Illegal transition {type(current).__name__}: {current.value} -> {target.value}"
        )


# --------------------------------------------------------------------------- #
#  Aggregates
# --------------------------------------------------------------------------- #
@dataclass(slots=True)
class VirtualAccount:
    id: str
    invoice_id: str
    exporter_id: str
    provider: str
    currency: Currency
    status: VAccountStatus
    iban: Optional[str] = None             # provider-issued; None until ALLOCATED
    provider_account_ref: Optional[str] = None
    created_at: Optional[datetime] = None


@dataclass(slots=True)
class PaymentIntent:
    id: str
    invoice_id: str
    virtual_account_id: str
    expected: Money                        # amount we expect the buyer to pay
    payout_currency: Currency              # MXN (peso) or USD
    status: IntentStatus
    fee_bps: int = 300                     # our discount/fee, basis points
    due_date: Optional[datetime] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


@dataclass(slots=True)
class WebhookEvent:
    id: str
    provider: str
    provider_event_id: str                 # idempotency key (unique)
    virtual_account_ref: str
    amount: Money
    signature_ok: bool
    payload: str
    received_at: datetime
    processed: bool = False


@dataclass(slots=True)
class Settlement:
    id: str
    payment_intent_id: str
    leg: SettlementLeg
    status: SettlementStatus
    src: Money
    dst: Money
    provider_ref: Optional[str] = None
    onchain_tx: Optional[str] = None
    attempts: int = 0
    created_at: Optional[datetime] = None


@dataclass(slots=True)
class LedgerEntry:
    journal_id: str
    account: LedgerAccount
    direction: LedgerDirection
    amount: Decimal
    currency: Currency
    intent_id: str
    memo: str = ""


@dataclass(slots=True)
class OutboxRecord:
    id: str
    intent_id: str
    action: OutboxAction
    dedupe_key: str                        # unique -> action enqueued once
    status: OutboxStatus
    payload: str = "{}"
    attempts: int = 0
    last_error: Optional[str] = None
