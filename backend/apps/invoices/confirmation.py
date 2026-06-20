"""
DocuSign-style invoice confirmation: open an envelope, capture the buyer's and
the bank's signatures, and (best-effort) anchor the completed confirmation on
XRPL as an XLS-70 Credential.

Postgres is authoritative. The on-chain anchor mirrors the tokenize_receivable
pattern in financing.py: a Devnet failure must never change a confirmation's
status or raise. The financing gate (financing._ensure_confirmed) reads the
CONFIRMED status this module produces.
"""
from __future__ import annotations

import hashlib
import secrets

from django.db.models import Q
from django.utils import timezone

from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import XrplWallet

from .models import Invoice, InvoiceConfirmation


class ConfirmationError(Exception):
    """A confirmation precondition was not met (caller maps to 4xx)."""


def build_document(invoice: Invoice) -> str:
    """Canonical, fiat-only confirmation text. No blockchain references."""
    due = invoice.due_date.isoformat() if invoice.due_date else "on agreed terms"
    return (
        "RECEIVABLE CONFIRMATION & NOTICE OF ASSIGNMENT\n"
        f"Invoice reference: {invoice.reference}\n"
        f"Buyer (debtor): {invoice.debtor_name}\n"
        f"Seller (creditor): {invoice.creditor_name}\n"
        f"Amount: {invoice.amount} {invoice.currency}\n"
        f"Due date: {due}\n"
        "\n"
        "By signing, the buyer confirms this is a genuine payable they owe, and "
        "agrees that this receivable has been assigned to Float — so at maturity "
        "the buyer will pay Float directly, not the seller. The buyer's bank "
        "co-signs to attest the payable is genuine.\n"
    )


def _document_hash(invoice: Invoice) -> str:
    return hashlib.sha256(build_document(invoice).encode("utf-8")).hexdigest()


def open_envelope(invoice: Invoice) -> InvoiceConfirmation:
    """
    Create (or reuse) the confirmation envelope for an invoice. Idempotent: a
    non-terminal envelope is returned as-is; a DECLINED/EXPIRED one is reset to
    PENDING with fresh tokens so it can be re-sent.
    """
    terminal = (InvoiceConfirmation.Status.DECLINED, InvoiceConfirmation.Status.EXPIRED)
    conf = getattr(invoice, "confirmation", None)
    if conf is not None and conf.status not in terminal:
        return conf

    fields = dict(
        status=InvoiceConfirmation.Status.PENDING,
        document_hash=_document_hash(invoice),
        buyer_token=secrets.token_urlsafe(32),
        bank_token=secrets.token_urlsafe(32),
        credential_type=f"INVOICE_CONFIRMED_{invoice.reference}"[:64],
        buyer_signer_name="", buyer_signed_at=None,
        bank_signer_name="", bank_signed_at=None,
        credential_tx_hash="", credential_accepted=False,
    )
    if conf is not None:  # reset a terminal envelope
        for k, v in fields.items():
            setattr(conf, k, v)
        conf.save()
        return conf
    return InvoiceConfirmation.objects.create(invoice=invoice, **fields)


def sign(token: str, signer_name: str, decision: str = "sign") -> tuple["InvoiceConfirmation", str]:
    """Record one party's signature (or decline). Returns (confirmation, role)."""
    conf = InvoiceConfirmation.objects.filter(
        Q(buyer_token=token) | Q(bank_token=token)
    ).select_related("invoice").first()
    if conf is None:
        raise ConfirmationError("Unknown confirmation token.")
    role = "buyer" if conf.buyer_token == token else "bank"

    # Terminal envelopes are immutable — re-POSTing a (bearer) token must be a no-op.
    if conf.status in (
        InvoiceConfirmation.Status.CONFIRMED,
        InvoiceConfirmation.Status.DECLINED,
        InvoiceConfirmation.Status.EXPIRED,
    ):
        return conf, role

    if decision not in ("sign", "decline"):
        raise ConfirmationError("Invalid decision.")

    if decision == "decline":
        conf.status = InvoiceConfirmation.Status.DECLINED
        conf.save(update_fields=["status", "updated_at"])
        return conf, role

    name = (signer_name or "").strip()
    if not name:
        raise ConfirmationError("A signer name is required to sign.")

    # Do not re-stamp a role that has already signed.
    if role == "buyer" and conf.buyer_signed_at is not None:
        return conf, role
    if role == "bank" and conf.bank_signed_at is not None:
        return conf, role

    now = timezone.now()
    if role == "buyer":
        conf.buyer_signer_name, conf.buyer_signed_at = name, now
    else:
        conf.bank_signer_name, conf.bank_signed_at = name, now

    conf.status = (
        InvoiceConfirmation.Status.CONFIRMED
        if conf.both_signed
        else InvoiceConfirmation.Status.PARTIALLY_SIGNED
    )
    conf.save()

    if conf.status == InvoiceConfirmation.Status.CONFIRMED:
        _anchor_on_chain(conf)
    return conf, role


def _anchor_on_chain(conf: InvoiceConfirmation) -> None:
    """
    Best-effort XLS-70 anchor: the bank wallet issues a Credential to the
    exporter; the exporter accepts. Any failure is swallowed — the confirmation
    stays CONFIRMED regardless (Postgres is authoritative).
    """
    try:
        bank = XrplWallet.objects.get(label="bank")
        exporter = XrplWallet.objects.get(address=conf.invoice.creditor_address)
    except XrplWallet.DoesNotExist:
        return
    try:
        res = services.issue_credential(bank.seed, exporter.address, conf.credential_type)
        if not getattr(res, "validated", False):
            return
        services.accept_credential(exporter.seed, bank.address, conf.credential_type)
        conf.credential_tx_hash = res.tx_hash
        conf.credential_accepted = True
        conf.save(update_fields=["credential_tx_hash", "credential_accepted", "updated_at"])
    except Exception:  # bleeding-edge primitive / Devnet flake — degrade gracefully
        return
