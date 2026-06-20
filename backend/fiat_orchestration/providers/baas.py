"""BaaS-style provider stub — an EMI / Banking-as-a-Service partner.

Models the BVNK / Bridge / Conduit pattern: an EMI issues virtual accounts,
runs the stablecoin ramp, and pays out. Same `BankingProvider` interface as the
AMINA stub — this file exists to prove the seam: the orchestrator below does not
import either provider directly, so we can switch partners by config alone.

The differences from the AMINA stub are deliberately realistic: different IBAN/
account format, a different webhook header + payload shape, and a different ramp
response. Endpoints are TODO; no real URLs or keys.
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
    hmac_verify,
)


class BaasProvider:
    name = "baas"

    def __init__(self, config: ProviderConfig, *, fail_fx_times: int = 0) -> None:
        self.config = config
        self._fail_fx_times = fail_fx_times

    # -- allocate ---------------------------------------------------------- #
    def allocate_viban(self, *, invoice_id: str, exporter_id: str,
                       currency: Currency) -> VIBANAllocation:
        # TODO(BAAS): POST {api_base}/v1/accounts
        #   headers: Api-Key: {api_key}
        #   body: {"customer": exporter_id, "reference": invoice_id, "currency": currency}
        #   -> {"id","virtualAccount":{"accountNumber","routingNumber"} | {"iban"}}
        acct = uuid.uuid4().hex[:18]
        # BaaS often gives a US virtual account number rather than an IBAN.
        return VIBANAllocation(iban=f"VA-{acct.upper()}", provider_account_ref=f"baas_{acct}")

    # -- balance ----------------------------------------------------------- #
    def get_balance(self, *, account_ref: str) -> Money:
        # TODO(BAAS): GET {api_base}/v1/accounts/{account_ref}
        return Money(Decimal("0"), Currency.USD)

    # -- webhook ----------------------------------------------------------- #
    def verify_and_parse_webhook(self, *, headers: Mapping[str, str],
                                 raw_body: bytes) -> WebhookParseResult:
        # BaaS-style: HMAC in `X-Webhook-Signature`; a flatter payload shape.
        sig = headers.get(self.config.webhook_sig_header, "")
        if not hmac_verify(self.config.webhook_secret, raw_body, sig):
            raise SignatureError("baas webhook signature mismatch")
        body = json.loads(raw_body.decode())
        # BaaS payload shape (TODO: confirm per provider):
        #   {"id","event","data":{"accountId","amount","currency"}}
        data = body["data"]
        return WebhookParseResult(
            provider_event_id=body["id"],
            virtual_account_ref=data["accountId"],
            amount=Money(Decimal(str(data["amount"])), Currency(data["currency"])),
            kind=body.get("event", "transfer.received"),
            raw=raw_body.decode(),
        )

    # -- FX / ramp --------------------------------------------------------- #
    def initiate_fx_conversion(self, *, request: FxRequest) -> FxResult:
        if self._fail_fx_times > 0:
            self._fail_fx_times -= 1
            raise FxError("baas ramp quote expired (injected)")
        # TODO(BAAS): POST {api_base}/v1/ramps  (or /transfers with on/off ramp)
        #   body: {"source": src.currency, "destination": dst_currency, "amount": src.amount}
        dst_amount = _convert(request.src.amount, request.leg)
        return FxResult(
            provider_ref=f"baas-ramp-{uuid.uuid4().hex[:12]}",
            src=request.src,
            dst=Money(dst_amount, request.dst_currency),
            onchain_tx=f"TEST-XRPL-{uuid.uuid4().hex[:24].upper()}",
        )

    # -- payout ------------------------------------------------------------ #
    def payout(self, *, request: PayoutRequest) -> PayoutResult:
        # TODO(BAAS): POST {api_base}/v1/payouts  (SPEI into Mexico via local rail)
        return PayoutResult(provider_payout_ref=f"baas-payout-{uuid.uuid4().hex[:12]}",
                            status="submitted")


def _convert(amount: Decimal, leg: SettlementLeg) -> Decimal:
    if leg is SettlementLeg.FIAT_TO_RLUSD:
        return amount
    if leg is SettlementLeg.RLUSD_TO_MXNB:
        return (amount * DEFAULT.rlusd_mxnb_rate).quantize(Decimal("0.01"))
    raise FxError(f"unsupported leg {leg}")
