"""The PARTNER-ADAPTER seam.

`BankingProvider` is the single interface the orchestrator talks to. Swapping
AMINA for a BaaS EMI means swapping the implementation here — core logic never
changes. All five methods correspond to a real partner API call; the stubs in
amina.py / baas.py mark each one with the endpoint shape we expect.

Nothing in this package ever holds fiat or issues an IBAN. These methods are
*requests to the licensed partner*, who does the regulated work.
"""
from __future__ import annotations

import hashlib
import hmac
from dataclasses import dataclass
from typing import Mapping, Optional, Protocol, runtime_checkable

from ..domain import Currency, Money, SettlementLeg


# --------------------------------------------------------------------------- #
#  Errors
# --------------------------------------------------------------------------- #
class ProviderError(RuntimeError):
    """Base for any partner-side failure."""


class SignatureError(ProviderError):
    """Webhook signature did not verify — reject, do not process."""


class FxError(ProviderError):
    """The fiat->RLUSD / RLUSD->MXNB conversion failed (retryable)."""


# --------------------------------------------------------------------------- #
#  DTOs crossing the seam
# --------------------------------------------------------------------------- #
@dataclass(frozen=True, slots=True)
class VIBANAllocation:
    iban: str                     # provider-issued account number (we just store it)
    provider_account_ref: str     # provider's internal id for the account


@dataclass(frozen=True, slots=True)
class WebhookParseResult:
    provider_event_id: str        # idempotency key from the partner
    virtual_account_ref: str      # which vIBAN received funds
    amount: Money
    kind: str                     # e.g. "payment.received"
    raw: str = ""


@dataclass(frozen=True, slots=True)
class FxRequest:
    intent_id: str
    leg: SettlementLeg
    src: Money
    dst_currency: Currency


@dataclass(frozen=True, slots=True)
class FxResult:
    provider_ref: str
    src: Money
    dst: Money
    onchain_tx: Optional[str]     # XRPL tx hash for the settlement leg


@dataclass(frozen=True, slots=True)
class PayoutRequest:
    intent_id: str
    exporter_id: str
    amount: Money
    rail: str                     # "SPEI" (MXN) | "WIRE"/"ACH" (USD)


@dataclass(frozen=True, slots=True)
class PayoutResult:
    provider_payout_ref: str
    status: str                   # "submitted" | "settled"


# --------------------------------------------------------------------------- #
#  Shared webhook signing (HMAC-SHA256 over the raw body)
# --------------------------------------------------------------------------- #
def hmac_sign(secret: str, raw_body: bytes) -> str:
    return hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()


def hmac_verify(secret: str, raw_body: bytes, signature: str) -> bool:
    expected = hmac_sign(secret, raw_body)
    return hmac.compare_digest(expected, signature or "")


# --------------------------------------------------------------------------- #
#  The interface
# --------------------------------------------------------------------------- #
@runtime_checkable
class BankingProvider(Protocol):
    name: str

    def allocate_viban(self, *, invoice_id: str, exporter_id: str,
                       currency: Currency) -> VIBANAllocation:
        """Ask the partner to open a dedicated virtual account for this invoice."""
        ...

    def get_balance(self, *, account_ref: str) -> Money:
        """Read the current balance held at the partner for a vIBAN."""
        ...

    def verify_and_parse_webhook(self, *, headers: Mapping[str, str],
                                 raw_body: bytes) -> WebhookParseResult:
        """Verify the partner's signature and parse the event. Raises SignatureError."""
        ...

    def initiate_fx_conversion(self, *, request: FxRequest) -> FxResult:
        """Convert one leg (fiat->RLUSD or RLUSD->MXNB) via the partner ramp."""
        ...

    def payout(self, *, request: PayoutRequest) -> PayoutResult:
        """Pay the exporter's local account (SPEI / wire)."""
        ...
