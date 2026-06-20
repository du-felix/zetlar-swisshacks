"""
Token-gated, FIAT-ONLY counterparty endpoints. The buyer and the bank reach
these via a signing link. Payloads deliberately contain NO blockchain fields —
the counterparty never learns a ledger is involved.
"""
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from . import confirmation
from .confirmation import ConfirmationError
from .models import InvoiceConfirmation


def _role(conf: InvoiceConfirmation, token: str) -> str:
    return "buyer" if conf.buyer_token == token else "bank"


def _signed(conf: InvoiceConfirmation) -> dict:
    return {
        "buyer": bool(conf.buyer_signed_at),
        "bank": bool(conf.bank_signed_at),
    }


@api_view(["GET"])
def confirm_detail(request, token):
    conf = InvoiceConfirmation.objects.filter(
        Q(buyer_token=token) | Q(bank_token=token)
    ).select_related("invoice").first()
    if conf is None:
        return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
    inv = conf.invoice
    return Response({
        "role": _role(conf, token),
        "status": conf.status,
        "mode": conf.mode,
        "bank_required": conf.bank_required,
        "signed": _signed(conf),
        "document": {
            "reference": inv.reference,
            "buyer_name": inv.debtor_name,
            "seller_name": inv.creditor_name,
            "amount": str(inv.amount),
            "currency": inv.currency,
            "due_date": inv.due_date.isoformat() if inv.due_date else None,
            "text": confirmation.build_document(inv, conf.mode),
        },
    })


@api_view(["POST"])
def confirm_sign(request, token):
    try:
        conf, role = confirmation.sign(
            token,
            request.data.get("signer_name", ""),
            decision=request.data.get("decision", "sign"),
        )
    except ConfirmationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    return Response({"role": role, "status": conf.status, "signed": _signed(conf)})
