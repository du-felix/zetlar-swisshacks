"""
Fractional share collateral for a receivable (XLS-33 MPT in Escrow).

Instead of handing the whole invoice to the lender, the originator tokenizes the
receivable into shares and escrows only a FRACTION as collateral — keeping the
rest as retained interest (skin in the game, expressed as shares). Two outcomes:
  * repay   → the exporter CANCELS the escrow and reclaims the pledged shares.
  * default → the pool FINISHES the escrow (reveals the fulfillment) and claims them.

Mirrors apps/invoices/financing.py: business logic lives here, the view actions
stay thin. The escrow fulfillment is the secret that unlocks the collateral — it
is stored on the Invoice server-side and NEVER serialized.
"""
from __future__ import annotations

import json
from decimal import Decimal

from django.conf import settings

from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import LendingPool, XrplWallet

from .models import Invoice


class CollateralError(Exception):
    """A pledge/claim/release can't proceed (bad state or missing wallet)."""


def _tx_url(tx_hash: str) -> str:
    return f"{settings.XRPL_EXPLORER_TX_BASE}{tx_hash}" if tx_hash else ""


def _exporter_wallet(invoice: Invoice) -> XrplWallet:
    if invoice.creditor_address:
        w = XrplWallet.objects.filter(address=invoice.creditor_address).first()
        if w:
            return w
    w = XrplWallet.objects.filter(label="exporter").first()
    if not w:
        raise CollateralError("Exporter wallet not managed here.")
    return w


def tokenize_and_pledge(
    invoice: Invoice, *, shares: int = 100, pledge_fraction: Decimal | None = None,
    cancel_after_seconds: int = 60,
) -> dict:
    """
    Tokenize the receivable into `shares` shares and pledge a fraction to the pool
    as collateral; the exporter keeps the rest. `pledge_fraction` defaults to the
    invoice advance rate.
    """
    if invoice.collateral_status != Invoice.Collateral.NONE:
        raise CollateralError(f"Already tokenized (status: {invoice.collateral_status}).")

    pool = LendingPool.current()
    if not pool:
        raise CollateralError("Demo not seeded — run `python manage.py seed_demo`.")

    try:
        issuer = XrplWallet.objects.get(label="issuer")
        broker = XrplWallet.objects.get(label="broker")
    except XrplWallet.DoesNotExist as exc:
        raise CollateralError("issuer/broker wallet not managed here.") from exc
    exporter = _exporter_wallet(invoice)

    frac = pledge_fraction if pledge_fraction is not None else invoice.advance_rate
    frac = Decimal(str(frac))
    pledged = max(1, min(shares, int((Decimal(shares) * frac).to_integral_value())))
    retained = shares - pledged
    # cancel_after must sit comfortably ahead of the ledger close time (a too-short
    # window is rejected with tecNO_PERMISSION); 60s is the safe floor (= maturity in prod).
    cancel_after = max(60, int(cancel_after_seconds))

    meta = json.dumps({  # XLS-89d so explorers can discover the receivable token
        "ticker": "ZINV", "name": f"Receivable {invoice.reference}",
        "desc": f"Tokenized export receivable {invoice.reference} ({invoice.amount} {invoice.currency})",
        "asset_class": "rwa", "issuer_name": "Zetlar",
    }).encode("utf-8").hex().upper()

    tok = services.create_invoice_token(issuer.seed, exporter.address, exporter.seed, shares, metadata=meta)
    if not tok.created_id:
        raise CollateralError(f"Tokenization failed: {tok.engine_result}")
    issuance_id = tok.created_id
    services.authorize_mpt(broker.seed, issuance_id)  # pool opts in to receive on claim
    condition, fulfillment = services.make_condition()
    esc = services.escrow_mpt(
        exporter.seed, broker.address, issuance_id, pledged, condition, cancel_after_seconds=cancel_after
    )
    if not esc.validated or esc.engine_result != "tesSUCCESS" or esc.sequence is None:
        raise CollateralError(f"Pledge escrow failed: {esc.engine_result}")
    kept = services.mpt_balance(exporter.address, issuance_id)

    invoice.token_issuance_id = issuance_id
    invoice.total_shares = shares
    invoice.pledged_shares = pledged
    invoice.retained_shares = retained
    invoice.escrow_owner_address = exporter.address
    invoice.escrow_sequence = esc.sequence
    invoice.escrow_condition = condition
    invoice.escrow_fulfillment = fulfillment  # secret, never serialized
    invoice.collateral_status = Invoice.Collateral.PLEDGED
    invoice.tokenize_tx_hash = tok.tx_hash
    invoice.pledge_tx_hash = esc.tx_hash
    invoice.save()

    return {
        "issuance_id": issuance_id,
        "total_shares": shares,
        "pledged_shares": pledged,
        "retained_shares": retained,
        "exporter_kept_shares": str(kept),
        "pledge_fraction": str(frac),
        "escrow": {
            "owner": exporter.address, "destination": broker.address, "sequence": esc.sequence,
            "condition": condition, "cancel_after_seconds": cancel_after,
            "tokenize_tx": _tx_url(tok.tx_hash), "pledge_tx": _tx_url(esc.tx_hash),
        },
        "network": settings.XRPL_NETWORK,
    }


def claim_collateral(invoice: Invoice) -> dict:
    """Default path: the pool reveals the fulfillment and finishes the escrow,
    taking ownership of the pledged shares."""
    if invoice.collateral_status != Invoice.Collateral.PLEDGED:
        raise CollateralError(f"No pledged collateral (status: {invoice.collateral_status}).")
    try:
        broker = XrplWallet.objects.get(label="broker")
    except XrplWallet.DoesNotExist as exc:
        raise CollateralError("broker wallet not found.") from exc

    fin = services.finish_mpt_escrow(
        broker.seed, invoice.escrow_owner_address, invoice.escrow_sequence,
        invoice.escrow_condition, invoice.escrow_fulfillment,
    )
    if not fin.validated or fin.engine_result != "tesSUCCESS":
        raise CollateralError(f"Claim failed: {fin.engine_result}")
    pool_shares = services.mpt_balance(broker.address, invoice.token_issuance_id)

    invoice.collateral_status = Invoice.Collateral.CLAIMED
    invoice.collateral_tx_hash = fin.tx_hash
    invoice.save()
    return {
        "claimed_shares": invoice.pledged_shares, "pool_shares_now": str(pool_shares),
        "tx_hash": fin.tx_hash, "explorer_url": _tx_url(fin.tx_hash),
    }


def release_collateral(invoice: Invoice) -> dict:
    """Repay path: after the lock window the exporter cancels the escrow and
    reclaims the pledged shares."""
    if invoice.collateral_status != Invoice.Collateral.PLEDGED:
        raise CollateralError(f"No pledged collateral (status: {invoice.collateral_status}).")
    exporter = _exporter_wallet(invoice)

    rel = services.cancel_mpt_escrow(exporter.seed, invoice.escrow_owner_address, invoice.escrow_sequence)
    if not rel.validated or rel.engine_result != "tesSUCCESS":
        raise CollateralError(f"Release failed (still locked until cancel_after?): {rel.engine_result}")
    kept = services.mpt_balance(exporter.address, invoice.token_issuance_id)

    invoice.collateral_status = Invoice.Collateral.RELEASED
    invoice.collateral_tx_hash = rel.tx_hash
    invoice.save()
    return {
        "released_shares": invoice.pledged_shares, "exporter_shares_now": str(kept),
        "tx_hash": rel.tx_hash, "explorer_url": _tx_url(rel.tx_hash),
    }
