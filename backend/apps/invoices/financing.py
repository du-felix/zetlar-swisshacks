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
from django.utils import timezone

from apps.xrpl_gateway import crypto, services
from apps.xrpl_gateway.models import LendingPool, XrplWallet

from .confirmation import effective_advance_rate
from .models import Invoice, InvoiceConfirmation

BANK_FX_SPREAD = Decimal("0.03")  # typical all-in bank markup on USD→MXN
ORIGINATION_FEE_RATE = Decimal("0.03")  # platform origination fee, % of face, skimmed from the advance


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


def _platform_signer() -> XrplWallet | None:
    """The platform account that signs on-chain attestations (the token issuer)."""
    return XrplWallet.objects.filter(label="issuer").first()


def anchor_credit_memory(invoice: Invoice, principal: Decimal) -> dict:
    """
    Write the permanent, Float-only credit record for this advance to the ledger.

    Three on-chain artifacts, all encrypted-but-publicly-verifiable:
      1. the invoice itself (anti-double-pledge on a shared ledger),
      2. the financing contract, OFFERED to the US buyer as a credential they can
         accept on-chain, and
      3. a FINANCED event appended to the exporter's on-chain credit history — the
         data the risk engine reads back to price repeat borrowers.

    Best-effort by design: a hiccup writing the credit memory must never undo a
    funded loan, so every artifact is attempted independently and failures are
    swallowed (the on-chain loan + MPToken remain the source of truth).
    """
    out: dict = {}
    issuer = _platform_signer()
    if not issuer or not invoice.creditor_address:
        return out
    saved_fields: list[str] = []

    # 1. Anchor the invoice — public integrity hash, encrypted body.
    record = {
        "ref": invoice.reference,
        "seller": invoice.creditor_name,
        "buyer": invoice.debtor_name,
        "face": str(invoice.amount),
        "ccy": invoice.currency,
        "due": invoice.due_date.isoformat() if invoice.due_date else None,
        "advance_rate": str(invoice.advance_rate),
        "principal_usd": str(principal),
    }
    try:
        att = services.attest_invoice(
            issuer.seed, invoice.creditor_address, reference=invoice.reference, record=record
        )
        if att.validated:
            invoice.attestation_tx_hash = att.tx_hash
            invoice.attestation_hash = crypto.content_hash(record)
            saved_fields += ["attestation_tx_hash", "attestation_hash"]
            out["invoice_attestation"] = {
                "tx_hash": att.tx_hash,
                "hash": invoice.attestation_hash,
                "explorer_url": _tx_url(att.tx_hash),
            }
    except Exception as exc:
        out.setdefault("warnings", []).append(f"invoice attestation not anchored on-chain: {exc}")

    # 2. Offer the financing contract to the buyer as an on-chain credential.
    buyer = XrplWallet.objects.filter(label="buyer").first()
    if buyer:
        terms = {
            "ref": invoice.reference,
            "lender": "Float USD liquidity vault",
            "borrower": invoice.creditor_name,
            "obligor": invoice.debtor_name,
            "principal_usd": str(principal),
            "advance_rate": str(invoice.advance_rate),
            "face_value": str(invoice.amount),
            "currency": invoice.currency,
            "due_date": invoice.due_date.isoformat() if invoice.due_date else None,
            "terms": "Buyer pays invoice face at maturity; exporter repays loan "
                     "principal + interest to the vault.",
        }
        try:
            con = services.issue_contract(
                issuer.seed, buyer.address, reference=invoice.reference, terms=terms
            )
            if con.validated:
                invoice.contract_tx_hash = con.tx_hash
                invoice.contract_hash = crypto.content_hash(terms)
                saved_fields += ["contract_tx_hash", "contract_hash"]
                out["contract"] = {
                    "tx_hash": con.tx_hash,
                    "hash": invoice.contract_hash,
                    "buyer_address": buyer.address,
                    "accepted": invoice.contract_accepted,
                    "explorer_url": _tx_url(con.tx_hash),
                }
        except Exception as exc:
            out.setdefault("warnings", []).append(f"financing contract not offered on-chain: {exc}")

    # 3. Append the FINANCED event to the exporter's on-chain credit history.
    ce = _record_credit_event(invoice, "FINANCED", principal)
    out.update(ce)
    if "credit_event" not in ce:
        out.setdefault("warnings", []).append("FINANCED credit event not recorded on-chain")

    if saved_fields:
        invoice.save(update_fields=[*saved_fields, "updated_at"])
    return out


def _record_credit_event(invoice: Invoice, event: str, amount: Decimal) -> dict:
    """Append one credit-lifecycle event to the exporter's on-chain history (best-effort)."""
    issuer = _platform_signer()
    if not issuer or not invoice.creditor_address:
        return {}
    try:
        res = services.record_credit_event(
            issuer.seed,
            invoice.creditor_address,
            {
                "event": event,
                "ref": invoice.reference,
                "amount": str(amount),
                "currency": "USD",
                "at": timezone.now().isoformat(timespec="seconds"),
            },
        )
        if res.validated:
            return {
                "credit_event": {
                    "event": event,
                    "tx_hash": res.tx_hash,
                    "explorer_url": _tx_url(res.tx_hash),
                }
            }
    except Exception:
        pass
    return {}


def finance_invoice(invoice: Invoice, *, financed_by: str = "manual") -> dict:
    """
    Atomically claim the invoice, then originate the advance on-chain.

    The claim (DRAFT → is_processing) is a single conditional UPDATE, so two
    concurrent callers — e.g. the autonomous agent's tick overlapping a manual
    click — can never both originate a loan against the same receivable. The
    claim is released by the inner function's final save (status → FINANCED) or
    by the finally on any failure, leaving the invoice retryable.
    """
    if not invoice.creditor_address:
        raise FinancingError("Invoice has no creditor_address to pay.")
    claimed = Invoice.objects.filter(
        pk=invoice.pk, status=Invoice.Status.DRAFT, is_processing=False
    ).update(is_processing=True)
    if not claimed:
        raise FinancingError(
            f"Invoice is not awaiting financing or is already being processed (status: {invoice.status})."
        )
    try:
        return _finance_invoice_inner(invoice, financed_by=financed_by)
    finally:
        Invoice.objects.filter(pk=invoice.pk, is_processing=True).update(is_processing=False)


def _finance_invoice_inner(invoice: Invoice, *, financed_by: str = "manual") -> dict:
    """
    Originate the advance on XRPL and return the full on-chain proof.

    1. Mint the receivable as an MPToken (XLS-33) — the tokenized paper.
    2. Originate an XLS-66 loan from the lender vault (principal = advance_rate ×
       face value); principal is disbursed to the exporter in USD.
    3. If the exporter wants pesos, convert USD→MXN through the AMM atomically.

    Mutates and saves the invoice to FINANCED on success. Caller (finance_invoice)
    holds the concurrency claim.
    """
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

    # The confirmation tier sets the effective rate: buyer+bank funds the full
    # underwritten rate, buyer-only funds less (see confirmation.effective_advance_rate).
    # `principal` is the loan amount drawn from the vault (repaid principal+interest at
    # settlement). The platform skims an origination fee off it; the exporter nets the
    # rest now and the reserve (face − principal) when the buyer pays.
    principal = (invoice.amount * effective_advance_rate(invoice)).quantize(Decimal("0.01"))
    fee = min(principal, (invoice.amount * ORIGINATION_FEE_RATE).quantize(Decimal("0.01")))
    net_advance = (principal - fee).quantize(Decimal("0.01"))

    # 1. Tokenize the verified receivable (best-effort, never blocks financing).
    band = getattr(getattr(invoice, "risk", None), "band", None)
    tokenize_receivable(invoice, pool, band=band)

    # 2. Originate the loan — principal lands in the exporter's USD balance.
    loan = services.create_loan(
        broker.seed, exporter.seed, pool.loan_broker_id, principal, data=_hex(invoice.reference)
    )
    if not loan.validated or loan.engine_result != "tesSUCCESS":
        raise FinancingError(f"Loan origination not validated: {loan.engine_result}")

    # 3. Skim the origination fee from the advance → platform (broker) revenue, in
    #    USD before any FX so the fee is charged on a stable base.
    if fee > 0:
        fee_tx = services.send_iou(exporter.seed, broker.address, usd, pool.issuer_address, fee)
        if not fee_tx.validated or fee_tx.engine_result != "tesSUCCESS":
            raise FinancingError(f"Origination fee transfer not validated: {fee_tx.engine_result}")

    # 4. Payout currency: USD direct, or MXN via on-chain FX — on the NET advance.
    fx = None
    if invoice.payout_currency == Invoice.Currency.MXN:
        conv = services.convert_currency(exporter.seed, pool.issuer_address, usd, net_advance, mxn)
        if not conv.validated or conv.engine_result != "tesSUCCESS" or not conv.delivered:
            raise FinancingError(f"FX conversion not validated: {conv.engine_result}")
        delivered = Decimal(conv.delivered)
        invoice.fx_tx_hash = conv.tx_hash
        invoice.fx_rate = (delivered / net_advance).quantize(Decimal("0.000001"))
        invoice.payout_amount = delivered.quantize(Decimal("0.01"))

        amm = services.amm_info(pool.issuer_address, usd, mxn) or {}
        mid = Decimal(amm.get("mid_price", "0"))
        bank_rate = (mid * (Decimal("1") - BANK_FX_SPREAD)).quantize(Decimal("0.0001"))
        bank_out = (net_advance * bank_rate).quantize(Decimal("0.01"))
        fx = {
            "from_currency": usd,
            "to_currency": mxn,
            "usd_in": str(net_advance),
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
        invoice.payout_amount = net_advance

    exporter_usd = services.iou_balance(exporter.address, usd, pool.issuer_address)
    exporter_mxn = services.iou_balance(exporter.address, mxn, pool.issuer_address)

    invoice.status = Invoice.Status.FINANCED
    invoice.financed_amount = principal
    invoice.loan_id = loan.created_id or ""
    invoice.financing_tx_hash = loan.tx_hash
    invoice.financed_by = financed_by
    invoice.save()

    # 4. On-chain credit memory: anchor the invoice + contract and append the
    #    FINANCED event to the exporter's permanent, Float-only credit history.
    credit_memory = anchor_credit_memory(invoice, principal)

    # Surface best-effort on-chain artifacts that didn't land, so a Devnet hiccup
    # shows as "pending" instead of a financed invoice with silently-missing proof.
    on_chain_warnings = list(credit_memory.get("warnings", []))
    if not invoice.receivable_mpt_id:
        on_chain_warnings.append("receivable token (MPT) not minted on-chain")

    return {
        "principal_usd": str(principal),
        "fee_usd": str(fee),
        "net_advance_usd": str(net_advance),
        "payout_currency": invoice.payout_currency,
        "payout_amount": str(invoice.payout_amount),
        "on_chain_warnings": on_chain_warnings,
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
        "credit_memory": credit_memory,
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
    Atomically claim the invoice (FINANCED → is_processing), then settle it.

    Same concurrency guard as finance_invoice: the agent's settlement pass and a
    manual settle can't both repay the same loan. Released by the inner function's
    final save (status → SETTLED) or by the finally on failure.
    """
    if not invoice.loan_id:
        raise FinancingError("Invoice has no on-chain loan to repay.")
    claimed = Invoice.objects.filter(
        pk=invoice.pk, status=Invoice.Status.FINANCED, is_processing=False
    ).update(is_processing=True)
    if not claimed:
        raise FinancingError(
            f"Invoice is not awaiting settlement or is already being processed (status: {invoice.status})."
        )
    try:
        return _settle_invoice_inner(invoice)
    finally:
        Invoice.objects.filter(pk=invoice.pk, is_processing=True).update(is_processing=False)


def _settle_invoice_inner(invoice: Invoice) -> dict:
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

    # Append the REPAID event to the exporter's on-chain credit history — this is
    # what earns a repeat borrower a better rate next time.
    credit_memory = _record_credit_event(invoice, "REPAID", repay)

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
        "credit_memory": credit_memory,
        "network": settings.XRPL_NETWORK,
        "validated": rep.validated,
    }


def accept_invoice_contract(invoice: Invoice) -> dict:
    """
    The US buyer accepts the financing contract on-chain (XLS-70 CredentialAccept).

    This is the buyer's cryptographic signature that they acknowledge the
    receivable and its terms — a trust-minimised agreement between parties who
    don't share a database. Records the acceptance on the invoice.
    """
    if not invoice.contract_tx_hash:
        raise FinancingError("No on-chain contract has been offered for this invoice yet.")
    if invoice.contract_accepted:
        return {
            "already_accepted": True,
            "tx_hash": invoice.contract_accept_tx_hash,
            "explorer_url": _tx_url(invoice.contract_accept_tx_hash) if invoice.contract_accept_tx_hash else None,
        }
    issuer = _platform_signer()
    buyer = XrplWallet.objects.filter(label="buyer").first()
    if not issuer or not buyer:
        raise FinancingError("Issuer or buyer wallet not managed here.")

    res = services.accept_contract(buyer.seed, issuer.address, invoice.reference)
    if not res.validated or res.engine_result != "tesSUCCESS":
        raise FinancingError(f"Contract acceptance not validated: {res.engine_result}")

    invoice.contract_accepted = True
    invoice.contract_accept_tx_hash = res.tx_hash
    invoice.save(update_fields=["contract_accepted", "contract_accept_tx_hash", "updated_at"])
    return {
        "accepted": True,
        "buyer_address": buyer.address,
        "tx_hash": res.tx_hash,
        "explorer_url": _tx_url(res.tx_hash),
        "contract_hash": invoice.contract_hash,
        "network": settings.XRPL_NETWORK,
    }


def default_invoice(invoice: Invoice) -> dict:
    """
    Mark a financed invoice as defaulted on-chain (XLS-66 LoanManage tfLoanDefault)
    and append a DEFAULTED event to the exporter's permanent credit history.

    The next time this exporter seeks financing, the risk engine reads that
    on-chain default back and prices their advance worse — the loss is remembered
    on a shared ledger, not just in our database.
    """
    if invoice.status != Invoice.Status.FINANCED:
        raise FinancingError(f"Only a financed invoice can default (status: {invoice.status}).")
    if not invoice.loan_id:
        raise FinancingError("Invoice has no on-chain loan to default.")

    pool = LendingPool.current()
    broker = XrplWallet.objects.filter(label="broker").first()
    if not pool or not broker:
        raise FinancingError("Broker wallet / pool not available.")

    res = services.loan_default(broker.seed, invoice.loan_id)
    if not res.validated or res.engine_result != "tesSUCCESS":
        raise FinancingError(f"Loan default not validated: {res.engine_result}")

    invoice.status = Invoice.Status.DEFAULTED
    invoice.default_tx_hash = res.tx_hash
    invoice.save(update_fields=["status", "default_tx_hash", "updated_at"])

    amount = invoice.financed_amount or (invoice.amount * invoice.advance_rate)
    credit_memory = _record_credit_event(invoice, "DEFAULTED", amount)
    return {
        "defaulted": True,
        "loss_usd": str(amount),
        "default_tx_hash": res.tx_hash,
        "explorer_url": _tx_url(res.tx_hash),
        "credit_memory": credit_memory,
        "network": settings.XRPL_NETWORK,
        "validated": res.validated,
    }
