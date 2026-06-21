"""
Banking core for the exporter (tenant) side: a derived balance + payouts to the
exporter's own bank (CLABE, over SPEI).

Balance is derived from invoices, not stored:
  available  = advances received (financed_amount on FINANCED/SETTLED) − payouts
  in_transit = reserve still held (face − advance) on FINANCED-not-yet-settled
The advance lands in the exporter's Float balance on finance; withdrawing sends
it to their bank. The reserve releases when the buyer settles.
"""
from __future__ import annotations

import secrets
from datetime import date
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from rest_framework import status as http
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.core.permissions import PlatformKeyWhenConfigured

from .models import Conversion, Invoice, Payout

ZERO = Decimal("0")


def _balance(creditor: str) -> dict:
    inv = Invoice.objects.filter(creditor_name=creditor)
    received = inv.filter(status__in=["financed", "settled"]).aggregate(
        s=Sum("financed_amount")
    )["s"] or ZERO
    in_transit = ZERO
    for i in inv.filter(status="financed"):
        adv = i.financed_amount or (i.amount * (i.advance_rate or Decimal("0.95")))
        in_transit += max(ZERO, i.amount - adv)
    paid_out = Payout.objects.filter(creditor_name=creditor).aggregate(s=Sum("amount"))["s"] or ZERO
    conv = Conversion.objects.filter(creditor_name=creditor)
    converted_usd = conv.aggregate(s=Sum("usd_amount"))["s"] or ZERO
    mxn_available = conv.aggregate(s=Sum("mxn_amount"))["s"] or ZERO
    available = received - paid_out - converted_usd
    if available < ZERO:
        available = ZERO
    return {
        "available": available,
        "in_transit": in_transit,
        "received": received,
        "paid_out": paid_out,
        "mxn_available": mxn_available,
        "currency": "USD",
    }


def _lock_creditor_ledger(creditor: str) -> None:
    """
    Serialise concurrent withdrawals for one creditor.

    ``available`` is derived from the creditor's prior Payout/Conversion rows, so
    taking a row-lock on those (inside an open transaction) forces two concurrent
    withdraw-or-convert requests to run one-after-another — closing the read-check
    -create TOCTOU where both could pass the ``amount > available`` check. Must be
    called inside a ``transaction.atomic()`` block. No-op effect on the values; it
    only blocks a competing transaction until this one commits.
    """
    list(Conversion.objects.filter(creditor_name=creditor).select_for_update())
    list(Payout.objects.filter(creditor_name=creditor).select_for_update())


def _usd_mxn_rate() -> Decimal:
    """The AMM USD→MXN rate (near-mid, ~0.5% fee). Falls back if the AMM is down."""
    try:
        from apps.xrpl_gateway.models import LendingPool
        from apps.xrpl_gateway import services
        pool = LendingPool.current()
        if pool:
            amm = services.amm_info(
                pool.issuer_address,
                settings.XRPL_STABLECOIN_CURRENCY,
                settings.XRPL_LOCAL_CURRENCY,
            ) or {}
            mid = Decimal(str(amm.get("mid_price") or "0"))
            fee = Decimal(str(amm.get("trading_fee") or 0)) / Decimal("100000")
            rate = (mid * (Decimal("1") - fee)).quantize(Decimal("0.0001"))
            if rate > ZERO:
                return rate
    except Exception:
        pass
    return Decimal("17.9000")


def _ser(b: dict) -> dict:
    return {k: (str(v) if isinstance(v, Decimal) else v) for k, v in b.items()}


@api_view(["GET"])
def balance(request):
    creditor = request.query_params.get("creditor", "")
    return Response(_ser(_balance(creditor)))


@api_view(["GET", "POST"])
@permission_classes([PlatformKeyWhenConfigured])
def conversions(request):
    """GET the tenant's USD→MXN conversions, or POST to convert available USD."""
    if request.method == "GET":
        creditor = request.query_params.get("creditor", "")
        rows = Conversion.objects.filter(creditor_name=creditor)
        return Response({"conversions": [c.as_dict() for c in rows]})

    d = request.data or {}
    creditor = d.get("creditor_name", "")
    try:
        usd = Decimal(str(d.get("usd", "0")))
    except (ValueError, TypeError):
        return Response({"detail": "invalid amount"}, status=http.HTTP_400_BAD_REQUEST)
    if usd <= ZERO:
        return Response({"detail": "amount must be positive"}, status=http.HTTP_400_BAD_REQUEST)
    rate = _usd_mxn_rate()
    mxn = (usd * rate).quantize(Decimal("0.01"))
    # Lock → re-check → create atomically so two concurrent conversions can't both
    # pass the available-balance check on the same funds.
    with transaction.atomic():
        _lock_creditor_ledger(creditor)
        avail = _balance(creditor)["available"]
        if usd > avail:
            return Response(
                {"detail": "amount exceeds available USD", "available": str(avail)},
                status=http.HTTP_400_BAD_REQUEST,
            )
        conv = Conversion.objects.create(creditor_name=creditor, usd_amount=usd, mxn_amount=mxn, rate=rate)
    return Response({"conversion": conv.as_dict(), "balance": _ser(_balance(creditor))})


@api_view(["GET", "POST"])
@permission_classes([PlatformKeyWhenConfigured])
def payouts(request):
    if request.method == "GET":
        creditor = request.query_params.get("creditor", "")
        rows = Payout.objects.filter(creditor_name=creditor)
        return Response({"payouts": [p.as_dict() for p in rows]})

    # POST → withdraw available balance to a CLABE
    d = request.data or {}
    creditor = d.get("creditor_name", "")
    try:
        amount = Decimal(str(d.get("amount", "0")))
    except (ValueError, TypeError):
        return Response({"detail": "invalid amount"}, status=http.HTTP_400_BAD_REQUEST)
    if amount <= ZERO:
        return Response({"detail": "amount must be positive"}, status=http.HTTP_400_BAD_REQUEST)
    # Lock → re-check → create atomically so two concurrent withdrawals can't both
    # pass the available-balance check on the same funds.
    with transaction.atomic():
        _lock_creditor_ledger(creditor)
        avail = _balance(creditor)["available"]
        if amount > avail:
            return Response(
                {"detail": "amount exceeds available balance", "available": str(avail)},
                status=http.HTTP_400_BAD_REQUEST,
            )
        p = Payout.objects.create(
            creditor_name=creditor,
            amount=amount,
            currency=d.get("currency", "USD"),
            clabe=d.get("clabe", ""),
            institution=d.get("institution", ""),
            status="paid",
            spei_ref="SPEI-" + secrets.token_hex(5).upper(),
            value_date=date.today(),
        )
    return Response({"payout": p.as_dict(), "balance": _ser(_balance(creditor))})
