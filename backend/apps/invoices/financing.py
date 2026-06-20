"""
Shared on-chain financing + settlement logic.

This is the single source of truth for *originating an invoice advance* and
*settling it at maturity* on XRPL. Both the synchronous REST action
(:class:`apps.invoices.views.InvoiceViewSet`) and the autonomous agent
(:mod:`apps.agent.engine`) call into here, so the agent funds invoices through
the exact same proven path a human click would.

Every function raises :class:`FinancingError` on a business/where-not-ready
problem and lets XRPL/network exceptions propagate to the caller (which maps
them to an HTTP status or an agent decision record).
"""
from __future__ import annotations

import json
from decimal import ROUND_UP, Decimal

from django.conf import settings

from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import LendingPool, XrplWallet

from .models import Invoice, InvoiceConfirmation

BANK_FX_SPREAD = Decimal("0.03")  # typical all-in bank markup on USD→MXN


class FinancingError(Exception):
    """A precondition for financing/settlement was not met (caller maps to 4xx/5xx)."""


def _ensure_confirmed(invoice: Invoice) -> None:
    """Refuse to finance an invoice the buyer + bank have not co-confirmed."""
    conf = getattr(invoice, "confirmation", None)
    if conf is None or conf.status != InvoiceConfirmation.Status.CONFIRMED:
        raise FinancingError(
            "Invoice is not buyer/bank-confirmed — cannot finance."
        )


def _hex(text: str) -> str:
    return text.encode("utf-8").hex()[:512]


def _tx_url(tx_hash: str) -> str:
    return f"{settings.XRPL_EXPLORER_TX_BASE}{tx_hash}"


def loan_repayment(loan_node: dict | None, principal: Decimal) -> Decimal:
    """
    Total owed to fully repay a loan (principal + interest + fees). The XLS-66
    loan object exposes this as TotalValueOutstanding; the single scheduled
    PeriodicPayment is equivalent for a one-payment invoice loan.
    """
    if loan_node:
        for key in ("TotalValueOutstanding", "PeriodicPayment"):
            value = loan_node.get(key)
            if value is not None:
                return (Decimal(str(value)) + Decimal("0.01")).quantize(
                    Decimal("0.01"), rounding=ROUND_UP
                )
        principal_out = loan_node.get("PrincipalOutstanding")
        if principal_out is not None:
            return (Decimal(str(principal_out)) * Decimal("1.01")).quantize(Decimal("0.01"))
    return (principal * Decimal("1.01")).quantize(Decimal("0.01"))


def tokenize_receivable(invoice: Invoice, pool: LendingPool, band: str | None = None) -> None:
    """
    Mint an XLS-33 MPToken issuance representing the verified receivable and
    record its id on the invoice. Best-effort: a minting failure must NEVER break
    financing, so the caller treats the loan object as the fallback representation.
    """
    if invoice.receivable_mpt_id:
        return
    try:
        issuer = XrplWallet.objects.get(label="issuer")
    except XrplWallet.DoesNotExist:
        return
    # XLS-89d-compliant JSON metadata so the receivable token is discoverable by
    # explorers/indexers (otherwise xrpl-py warns and indexers skip it).
    meta = json.dumps({
        "ticker": "ZRCV",
        "name": f"zetlar receivable {invoice.reference}",
        "desc": f"Verified export receivable: {invoice.creditor_name} -> {invoice.debtor_name}",
        "icon": "https://zetlar.example/receivable.png",
        "asset_class": "rwa",
        "asset_subclass": "private_credit",
        "issuer_name": "zetlar",
        "additional_info": {
            "invoice_reference": invoice.reference,
            "risk_band": band or "unrated",
            "face_value": str(invoice.amount),
            "currency": invoice.currency,
        },
    }, separators=(",", ":"))
    try:
        res = services.mint_receivable_token(issuer.seed, metadata=meta)
    except Exception:  # bleeding-edge primitive — degrade gracefully
        return
    if res.validated and res.created_id:
        invoice.receivable_mpt_id = res.created_id
        invoice.receivable_mint_tx_hash = res.tx_hash
        invoice.save(update_fields=["receivable_mpt_id", "receivable_mint_tx_hash", "updated_at"])


def finance_invoice(invoice: Invoice, *, financed_by: str = "manual") -> dict:
    """
    Originate the advance on XRPL and return the full on-chain proof.

    1. Mint the receivable as an MPToken (XLS-33) — the tokenized paper.
    2. Originate an XLS-66 loan from the lender vault (principal = advance_rate ×
       face value); principal is disbursed to the exporter in USD.
    3. If the exporter wants pesos, convert USD→MXN through the AMM atomically.

    Mutates and saves the invoice to FINANCED on success.
    """
    if invoice.status != Invoice.Status.DRAFT:
        raise FinancingError(f"Invoice is not awaiting financing (status: {invoice.status}).")
    if not invoice.creditor_address:
        raise FinancingError("Invoice has no creditor_address to pay.")
    _ensure_confirmed(invoice)

    pool = LendingPool.current()
    if not pool:
        raise FinancingError("Demo not seeded — run `python manage.py seed_demo`.")

    usd = settings.XRPL_STABLECOIN_CURRENCY
    mxn = settings.XRPL_LOCAL_CURRENCY
    try:
        broker = XrplWallet.objects.get(label="broker")
        exporter = XrplWallet.objects.get(address=invoice.creditor_address)
    except XrplWallet.DoesNotExist:
        raise FinancingError("Broker or exporter wallet not managed here (non-custodial creditor?).")

    principal = (invoice.amount * invoice.advance_rate).quantize(Decimal("0.01"))

    # 1. Tokenize the verified receivable (best-effort, never blocks financing).
    band = getattr(getattr(invoice, "risk", None), "band", None)
    tokenize_receivable(invoice, pool, band=band)

    # 2. Originate the loan — principal lands in the exporter's USD balance.
    loan = services.create_loan(
        broker.seed, exporter.seed, pool.loan_broker_id, principal, data=_hex(invoice.reference)
    )
    if not loan.validated or loan.engine_result != "tesSUCCESS":
        raise FinancingError(f"Loan origination not validated: {loan.engine_result}")

    # 3. Payout currency: USD direct, or MXN via on-chain FX.
    fx = None
    if invoice.payout_currency == Invoice.Currency.MXN:
        conv = services.convert_currency(exporter.seed, pool.issuer_address, usd, principal, mxn)
        if not conv.validated or conv.engine_result != "tesSUCCESS" or not conv.delivered:
            raise FinancingError(f"FX conversion not validated: {conv.engine_result}")
        delivered = Decimal(conv.delivered)
        invoice.fx_tx_hash = conv.tx_hash
        invoice.fx_rate = (delivered / principal).quantize(Decimal("0.000001"))
        invoice.payout_amount = delivered.quantize(Decimal("0.01"))

        amm = services.amm_info(pool.issuer_address, usd, mxn) or {}
        mid = Decimal(amm.get("mid_price", "0"))
        bank_rate = (mid * (Decimal("1") - BANK_FX_SPREAD)).quantize(Decimal("0.0001"))
        bank_out = (principal * bank_rate).quantize(Decimal("0.01"))
        fx = {
            "from_currency": usd,
            "to_currency": mxn,
            "usd_in": str(principal),
            "mxn_out": str(invoice.payout_amount),
            "effective_rate": str(invoice.fx_rate),
            "amm_mid_price": str(mid),
            "bank_rate": str(bank_rate),
            "bank_mxn_out": str(bank_out),
            "extra_mxn_vs_bank": str((invoice.payout_amount - bank_out).quantize(Decimal("0.01"))),
            "tx_hash": conv.tx_hash,
            "explorer_url": _tx_url(conv.tx_hash),
        }
    else:
        invoice.payout_amount = principal

    exporter_usd = services.iou_balance(exporter.address, usd, pool.issuer_address)
    exporter_mxn = services.iou_balance(exporter.address, mxn, pool.issuer_address)

    invoice.status = Invoice.Status.FINANCED
    invoice.financed_amount = principal
    invoice.loan_id = loan.created_id or ""
    invoice.financing_tx_hash = loan.tx_hash
    invoice.financed_by = financed_by
    invoice.save()

    return {
        "principal_usd": str(principal),
        "payout_currency": invoice.payout_currency,
        "payout_amount": str(invoice.payout_amount),
        "fx": fx,
        "loan": {
            "loan_id": loan.created_id,
            "tx_hash": loan.tx_hash,
            "explorer_url": _tx_url(loan.tx_hash),
            "broker_id": pool.loan_broker_id,
            "vault_id": pool.vault_id,
        },
        "receivable": {
            "mpt_issuance_id": invoice.receivable_mpt_id or None,
            "tx_hash": invoice.receivable_mint_tx_hash or None,
            "explorer_url": _tx_url(invoice.receivable_mint_tx_hash) if invoice.receivable_mint_tx_hash else None,
        },
        "exporter_address": exporter.address,
        "exporter_balance_usd": str(exporter_usd),
        "exporter_balance_mxn": str(exporter_mxn),
        "network": settings.XRPL_NETWORK,
        "ledger_index": loan.raw.get("ledger_index"),
        "validated": loan.validated,
        "financed_by": financed_by,
    }


def settle_invoice(invoice: Invoice) -> dict:
    """
    Maturity, modelled as a *true-sale* factoring settlement (non-recourse):

      1. The buyer (US importer) pays the invoice face to the **factor** (broker) —
         the receivable was assigned to us at financing, so the buyer pays us, not
         the seller. The seller is never in the settlement path.
      2. The factor repays the XLS-66 loan (principal + interest) → vault + lender
         yield, on the borrower's behalf.
      3. The factor remits the **holdback** (face − repayment) to the seller.

    This is the key difference from invoice-discounting-with-recourse: the seller
    can't touch the buyer's payment and isn't liable if the buyer defaults — the
    risk we carry is the *buyer's*, which is what we underwrite (and what the
    XLS-66 first-loss waterfall covers on default).
    """
    if invoice.status != Invoice.Status.FINANCED:
        raise FinancingError(f"Invoice is not awaiting settlement (status: {invoice.status}).")
    if not invoice.loan_id:
        raise FinancingError("Invoice has no on-chain loan to repay.")

    pool = LendingPool.current()
    usd = settings.XRPL_STABLECOIN_CURRENCY
    try:
        broker = XrplWallet.objects.get(label="broker")
        buyer = XrplWallet.objects.get(label="buyer")
        exporter = XrplWallet.objects.get(address=invoice.creditor_address)
    except XrplWallet.DoesNotExist:
        raise FinancingError("Broker, buyer or exporter wallet not found.")

    vault_before = services.vault_info(pool.vault_id) or {}
    loan_node = services.loan_info(invoice.loan_id)
    repay = loan_repayment(loan_node, invoice.financed_amount or Decimal("0"))
    face = invoice.amount
    holdback = max(Decimal("0"), (face - repay).quantize(Decimal("0.01")))

    # 1. Buyer pays the assigned receivable to the FACTOR (broker), not the seller.
    #    The receivable was sold to us at financing, so the buyer's obligation is
    #    discharged by paying us — the seller is out of the cash path.
    pay = services.send_iou(buyer.seed, broker.address, usd, pool.issuer_address, face)
    # 2. Clear the XLS-66 loan. The lending protocol requires the borrower-of-record
    #    to execute LoanPay (LoanPay by any other party → tecNO_PERMISSION), so the
    #    factor funds the exact repayment to the borrower's wallet and it clears the
    #    loan in the same flow — the seller only ever passes the protocol leg through.
    services.send_iou(broker.seed, exporter.address, usd, pool.issuer_address, repay)
    rep = services.loan_pay(exporter.seed, invoice.loan_id, usd, pool.issuer_address, repay)
    if not rep.validated or rep.engine_result != "tesSUCCESS":
        raise FinancingError(f"Loan repayment not validated: {rep.engine_result}")
    # 3. Factor remits the holdback (face − repayment) to the seller.
    holdback_tx = None
    if holdback > 0:
        hb = services.send_iou(broker.seed, exporter.address, usd, pool.issuer_address, holdback)
        holdback_tx = hb.tx_hash
    vault_after = services.vault_info(pool.vault_id) or {}

    invoice.status = Invoice.Status.SETTLED
    invoice.settlement_tx_hash = rep.tx_hash
    invoice.save()

    def _f(v, key):
        return v.get(key) if v else None

    return {
        "buyer_paid_usd": str(face),
        "buyer_payment_tx_hash": pay.tx_hash,
        "repayment_usd": str(repay),
        "repayment_tx_hash": rep.tx_hash,
        "explorer_url": _tx_url(rep.tx_hash),
        "holdback_usd": str(holdback),
        "holdback_tx_hash": holdback_tx,
        "holdback_explorer_url": _tx_url(holdback_tx) if holdback_tx else None,
        "pool_available_before": _f(vault_before, "assets_available"),
        "pool_available_after": _f(vault_after, "assets_available"),
        "pool_tvl_after": _f(vault_after, "assets_total"),
        "network": settings.XRPL_NETWORK,
        "validated": rep.validated,
    }
