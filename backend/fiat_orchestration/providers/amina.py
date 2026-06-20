"""AMINA-style provider stub — a *licensed bank* partner.

AMINA (FINMA-licensed) would hold client funds and issue the vIBAN. We call
their REST API. Every network call is stubbed and marked TODO with the endpoint
shape we expect; no real URLs or keys are baked in (they come from config/env).

Mental model: AMINA gives us a real Swiss IBAN per invoice, fires signed
webhooks on credit, and exposes a regulated ramp into RLUSD.
"""
from __future__ import annotations

import json
import uuid
from decimal import Decimal
from typing import Mapping

from ..config import DEFAULT, ProviderConfig
from ..domain import Currency, Money, SettlementLeg
from .base import (
    FxError,
    FxRequest,
    FxResult,
    PayoutRequest,
    PayoutResult,
    SignatureError,
    VIBANAllocation,
    WebhookParseResult,
    hmac_sign,
    hmac_verify,
)


class AminaBankProvider:
    name = "amina"

    def __init__(self, config: ProviderConfig, *, fail_fx_times: int = 0) -> None:
        self.config = config
        # Test hook: make the FX ramp fail the first N calls to exercise retry.
        self._fail_fx_times = fail_fx_times

    # -- allocate ---------------------------------------------------------- #
    def allocate_viban(self, *, invoice_id: str, exporter_id: str,
                       currency: Currency) -> VIBANAllocation:
        # TODO(AMINA): POST {api_base}/v1/virtual-accounts
        #   headers: Authorization: Bearer {api_key}
        #   body: {"reference": invoice_id, "holder": exporter_id, "currency": currency}
        #   -> {"iban": "...", "accountId": "..."}
        suffix = uuid.uuid4().hex[:16].upper()
        iban = f"CH93{suffix}"                     # placeholder format; real IBAN from AMINA
        return VIBANAllocation(iban=iban, provider_account_ref=f"amina-acct-{suffix.lower()}")

    # -- balance ----------------------------------------------------------- #
    def get_balance(self, *, account_ref: str) -> Money:
        # TODO(AMINA): GET {api_base}/v1/virtual-accounts/{account_ref}/balance
        return Money(Decimal("0"), Currency.USD)

    # -- webhook ----------------------------------------------------------- #
    def verify_and_parse_webhook(self, *, headers: Mapping[str, str],
                                 raw_body: bytes) -> WebhookParseResult:
        # AMINA-style: HMAC-SHA256 of the raw body in `X-AMINA-Signature`.
        sig = headers.get(self.config.webhook_sig_header, "")
        if not hmac_verify(self.config.webhook_secret, raw_body, sig):
            raise SignatureError("amina webhook signature mismatch")
        body = json.loads(raw_body.decode())
        # AMINA payload shape (TODO: confirm against their docs):
        #   {"eventId","type","account":{"iban"},"amount":{"value","currency"}}
        amt = body["amount"]
        return WebhookParseResult(
            provider_event_id=body["eventId"],
            virtual_account_ref=body["account"]["iban"],
            amount=Money(Decimal(str(amt["value"])), Currency(amt["currency"])),
            kind=body.get("type", "payment.received"),
            raw=raw_body.decode(),
        )

    # -- FX / ramp --------------------------------------------------------- #
    def initiate_fx_conversion(self, *, request: FxRequest) -> FxResult:
        if self._fail_fx_times > 0:
            self._fail_fx_times -= 1
            # TODO(AMINA): real failures look like HTTP 5xx / quote-expired.
            raise FxError("amina ramp temporarily unavailable (injected)")
        # TODO(AMINA): POST {api_base}/v1/conversions
        #   body: {"from": src.currency, "to": dst_currency, "amount": src.amount}
        #   -> {"conversionId","filled":{"value","currency"},"onchainTx"}
        dst_amount = _convert(request.src.amount, request.leg)
        return FxResult(
            provider_ref=f"amina-fx-{uuid.uuid4().hex[:12]}",
            src=request.src,
            dst=Money(dst_amount, request.dst_currency),
            onchain_tx=f"TEST-XRPL-{uuid.uuid4().hex[:24].upper()}",  # clearly a stub tx
        )

    # -- payout ------------------------------------------------------------ #
    def payout(self, *, request: PayoutRequest) -> PayoutResult:
        # TODO(AMINA): POST {api_base}/v1/payouts
        #   body: {"rail": request.rail, "amount": ..., "beneficiary": exporter_id}
        return PayoutResult(provider_payout_ref=f"amina-payout-{uuid.uuid4().hex[:12]}",
                            status="submitted")


def _convert(amount: Decimal, leg: SettlementLeg) -> Decimal:
    if leg is SettlementLeg.FIAT_TO_RLUSD:
        return amount                                  # USD -> RLUSD, 1:1
    if leg is SettlementLeg.RLUSD_TO_MXNB:
        return (amount * DEFAULT.rlusd_mxnb_rate).quantize(Decimal("0.01"))
    raise FxError(f"unsupported leg {leg}")
