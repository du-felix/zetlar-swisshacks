"""
Mock e-mail delivery for invoice confirmations.

For the demo we do NOT integrate a real ESP. Instead, when a confirmation
envelope is opened we "send" one e-mail per signing party — the buyer (their
accounts-payable desk) and the buyer's bank — each carrying that party's own
signing link. Each send is:

  * printed to the runserver console (Django's console e-mail backend), and
  * persisted to the ConfirmationEmail outbox so the operator dashboard / admin
    can show exactly what went out.

The point this makes: the seller never receives the buyer's or the bank's link.
The links go straight to the counterparties' inboxes, so the seller cannot
self-sign on their behalf.
"""
from __future__ import annotations

import logging
import re

from django.conf import settings
from django.core.mail import send_mail

from .models import ConfirmationEmail, Invoice, InvoiceConfirmation

logger = logging.getLogger(__name__)

# Reserved-for-documentation TLD (RFC 2606) — clearly never a real address.
_DOMAIN = "example"

# Each US buyer's primary settlement bank. The bank is who co-signs to attest the
# payable is genuine, so every bank has its own confirmations inbox. Buyers not
# listed here fall back to a deterministically derived bank (see buyer_bank).
_BANK_BY_BUYER: dict[str, str] = {
    "Caterpillar Inc": "JPMorgan Chase",
    "John Deere": "Bank of America",
    "General Motors": "Citibank",
    "Cummins": "PNC Bank",
    "Honeywell": "Citibank",
    "Ford Motor Co": "JPMorgan Chase",
    "Tesla Inc": "Wells Fargo",
    "Whirlpool": "JPMorgan Chase",
    "Lear Corporation": "Bank of America",
    "BorgWarner": "Citibank",
    "Stanley Black & Decker": "Bank of America",
    "Aptiv PLC": "Citibank",
    "TE Connectivity": "JPMorgan Chase",
}


def _slug(name: str) -> str:
    """A lowercase, punctuation-free handle usable in a mock e-mail address."""
    # Drop common corporate suffixes so "John Deere" → johndeere, not johndeereco.
    name = re.sub(r"\b(inc|co|corp|corporation|plc|llc|ltd|company)\b", "", name, flags=re.I)
    return re.sub(r"[^a-z0-9]", "", name.lower()) or "buyer"


def buyer_email(buyer_name: str) -> str:
    """The buyer's accounts-payable inbox (mock)."""
    return f"accounts.payable@{_slug(buyer_name)}.{_DOMAIN}"


def buyer_bank(buyer_name: str) -> tuple[str, str]:
    """(bank_name, bank_email) for the buyer's bank (mock, deterministic)."""
    bank_name = _BANK_BY_BUYER.get(buyer_name) or f"{buyer_name} Settlement Bank"
    return bank_name, f"confirmations@{_slug(bank_name)}.{_DOMAIN}"


def _send_one(*, to_email: str, to_name: str, subject: str, body: str) -> None:
    """Best-effort mock send: print + log. Never raises (mirrors the on-chain anchor)."""
    try:
        send_mail(
            subject,
            body,
            getattr(settings, "DEFAULT_FROM_EMAIL", "no-reply@float.example"),
            [to_email],
            fail_silently=True,
        )
    except Exception:  # pragma: no cover - console backend never fails, belt-and-suspenders
        logger.exception("mock confirmation e-mail to %s failed", to_email)
    logger.info("📧 confirmation e-mail → %s <%s>: %s", to_name, to_email, subject)


def _body(*, greeting: str, invoice: Invoice, link: str, ask: str) -> str:
    due = invoice.due_date.isoformat() if invoice.due_date else "on agreed terms"
    return (
        f"{greeting}\n\n"
        f"{ask}\n\n"
        f"  Invoice:  {invoice.reference}\n"
        f"  Buyer:    {invoice.debtor_name}\n"
        f"  Seller:   {invoice.creditor_name}\n"
        f"  Amount:   {invoice.amount} {invoice.currency}\n"
        f"  Due date: {due}\n\n"
        f"Review and sign here:\n{link}\n\n"
        "This link is unique to you — please do not forward it.\n"
        "— Float Confirmations"
    )


def send_confirmation_requests(
    invoice: Invoice,
    conf: InvoiceConfirmation,
    *,
    buyer_link: str,
    bank_link: str,
) -> list[dict]:
    """
    Send (mock) one signing e-mail to the buyer and one to the buyer's bank, and
    record both in the outbox. Returns lightweight receipts for the API/UI.
    """
    bank_name, bank_addr = buyer_bank(invoice.debtor_name)
    buyer_addr = buyer_email(invoice.debtor_name)

    recipients = [
        {
            "role": ConfirmationEmail.Role.BUYER,
            "to_name": invoice.debtor_name,
            "to_email": buyer_addr,
            "link": buyer_link,
            "subject": f"Action required: confirm invoice {invoice.reference}",
            "body": _body(
                greeting=f"Hello {invoice.debtor_name} Accounts Payable,",
                invoice=invoice,
                link=buyer_link,
                ask=(
                    f"{invoice.creditor_name} has assigned this receivable to Float. "
                    "Please confirm the payable is genuine and that, at maturity, you "
                    "will pay Float directly."
                ),
            ),
        },
        {
            "role": ConfirmationEmail.Role.BANK,
            "to_name": bank_name,
            "to_email": bank_addr,
            "link": bank_link,
            "subject": f"Co-sign request: invoice {invoice.reference} ({invoice.debtor_name})",
            "body": _body(
                greeting=f"Hello {bank_name} Trade Finance team,",
                invoice=invoice,
                link=bank_link,
                ask=(
                    f"Your client {invoice.debtor_name} has a payable to {invoice.creditor_name} "
                    "that has been assigned to Float. Please co-sign to attest the payable is genuine."
                ),
            ),
        },
    ]

    # Respect the confirmation tier: a buyer-only confirmation never involves the
    # bank, so don't email them.
    if not conf.bank_required:
        recipients = [r for r in recipients if r["role"] != ConfirmationEmail.Role.BANK]

    receipts: list[dict] = []
    for r in recipients:
        _send_one(
            to_email=r["to_email"],
            to_name=r["to_name"],
            subject=r["subject"],
            body=r["body"],
        )
        ConfirmationEmail.objects.create(
            confirmation=conf,
            role=r["role"],
            to_name=r["to_name"],
            to_email=r["to_email"],
            subject=r["subject"],
            body=r["body"],
            link=r["link"],
        )
        receipts.append(
            {
                "role": r["role"],
                "to_name": r["to_name"],
                "to_email": r["to_email"],
                "subject": r["subject"],
            }
        )
    return receipts
