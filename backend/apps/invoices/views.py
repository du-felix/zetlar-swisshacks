import datetime
import json
from decimal import ROUND_UP, Decimal
from uuid import uuid4

from django.conf import settings
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.risk import services as risk_services
from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import LendingPool, XrplWallet

from .models import Invoice
from .serializers import InvoiceSerializer

BANK_FX_SPREAD = Decimal("0.03")  # what a bank typically shaves on USD→MXN (~3%)


def _hex(text: str) -> str:
    return text.encode("utf-8").hex()[:512]


def _tx_url(tx_hash: str) -> str:
    return f"{settings.XRPL_EXPLORER_TX_BASE}{tx_hash}"


def _loan_repayment(loan_node: dict | None, principal: Decimal) -> Decimal:
    """
    Total amount owed to fully repay the loan (principal + interest + fees). The
    XLS-66 loan object exposes this directly as TotalValueOutstanding; the single
    scheduled PeriodicPayment is equivalent for a one-payment invoice loan.
    """
    if loan_node:
        for key in ("TotalValueOutstanding", "PeriodicPayment"):
            value = loan_node.get(key)
            if value is not None:
                # Round UP + tiny buffer: must be >= the exact outstanding (which
                # keeps accruing), and overpayment is enabled on the loan.
                return (Decimal(str(value)) + Decimal("0.01")).quantize(Decimal("0.01"), rounding=ROUND_UP)
        principal_out = loan_node.get("PrincipalOutstanding")
        if principal_out is not None:
            return (Decimal(str(principal_out)) * Decimal("1.01")).quantize(Decimal("0.01"))
    return (principal * Decimal("1.01")).quantize(Decimal("0.01"))


class InvoiceViewSet(viewsets.ModelViewSet):
    """
    CRUD for invoices plus the two money actions:

      POST /api/invoices/<id>/finance/   originate the advance on-chain
      POST /api/invoices/<id>/settle/    buyer repays at maturity → lender yield
    """

    queryset = Invoice.objects.order_by("-created_at")
    serializer_class = InvoiceSerializer

    def get_queryset(self):
        """All invoices, or just one exporter's when ?exporter=<id> is given."""
        qs = super().get_queryset()
        exporter_id = self.request.query_params.get("exporter")
        if exporter_id:
            qs = qs.filter(exporter_id=exporter_id)
        return qs

    def perform_create(self, serializer):
        # In the demo the exporter submitting an invoice is our seeded custodial
        # wallet, so default the payout address to it when the client omits one.
        # If an Exporter (FK) is supplied, prefer their custodial wallet address.
        extra = {}
        if not serializer.validated_data.get("creditor_address"):
            exporter = serializer.validated_data.get("exporter")
            if exporter and exporter.wallet_address:
                extra["creditor_address"] = exporter.wallet_address
            else:
                wallet = XrplWallet.objects.filter(label="exporter").first()
                if wallet:
                    extra["creditor_address"] = wallet.address
        serializer.save(**extra)

    @action(detail=True, methods=["get"])
    def offer(self, request, pk=None):
        """
        The financing offer for this invoice — what the exporter sees before
        accepting. Computed from the risk assessment (get-or-compute, no mutation
        on a GET) and the invoice face value. All money fields are strings, 2dp.
        """
        invoice = self.get_object()
        assessment = risk_services.assess_invoice(invoice, sync_advance_rate=False)

        amount = invoice.amount
        rate = assessment.recommended_advance_rate
        if rate is None or rate <= 0:
            rate = invoice.advance_rate
        advance_amount = (amount * rate).quantize(Decimal("0.01"))
        holdback_amount = (amount - advance_amount).quantize(Decimal("0.01"))

        if invoice.due_date:
            days = max((invoice.due_date - datetime.date.today()).days, 1)
        else:
            days = 60

        apr = assessment.implied_apr  # may be None
        apr_pct = Decimal(str(apr)) if apr is not None else Decimal("15")
        # Informational financing cost (the exporter ultimately pays via on-chain
        # loan interest); ACT/360 over the tenor.
        fee_amount = (
            advance_amount * (apr_pct / Decimal("100")) * (Decimal(days) / Decimal("360"))
        ).quantize(Decimal("0.01"))
        fee_pct = (fee_amount / amount * Decimal("100")).quantize(Decimal("0.01")) if amount else Decimal("0")

        return Response(
            {
                "invoice": invoice.id,
                "decision": assessment.decision,
                "advance_rate": str(rate.quantize(Decimal("0.0001"))),
                "advance_amount": str(advance_amount),
                "holdback_amount": str(holdback_amount),
                "fee_amount": str(fee_amount),
                "fee_pct": str(fee_pct),
                "apr": (str(apr) if apr is not None else "15"),
                "payout_currency": invoice.payout_currency,
                "you_get_now": str(advance_amount),
                "you_get_at_settlement": str(holdback_amount),
                "risk_score": str(assessment.score),
                "band": assessment.band,
            }
        )

    @action(detail=True, methods=["post"])
    def finance(self, request, pk=None):
        """
        Advance the exporter against their invoice, on XRPL:

          1. Originate an XLS-66 loan from the lender vault (principal = advance_rate
             × face value). The principal is disbursed to the exporter in USD.
          2. If the exporter wants pesos, convert USD→MXN through the AMM in one
             atomic on-chain step (real FX, ~0.5% vs a bank's ~3%).

        Returns the full on-chain proof for the UI.
        """
        invoice = self.get_object()
        if invoice.status != Invoice.Status.DRAFT:
            return Response(
                {"detail": f"Invoice is not awaiting financing (status: {invoice.status})."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not invoice.creditor_address:
            return Response(
                {"detail": "Invoice has no creditor_address to pay."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        pool = LendingPool.current()
        if not pool:
            return Response(
                {"detail": "Demo not seeded — run `python manage.py seed_demo`."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        usd = settings.XRPL_STABLECOIN_CURRENCY
        mxn = settings.XRPL_LOCAL_CURRENCY
        try:
            broker = XrplWallet.objects.get(label="broker")
            exporter = XrplWallet.objects.get(address=invoice.creditor_address)
        except XrplWallet.DoesNotExist:
            return Response(
                {"detail": "Broker or exporter wallet not managed here (non-custodial creditor?)."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        principal = (invoice.amount * invoice.advance_rate).quantize(Decimal("0.01"))
        fx = None
        try:
            # 1. Originate the loan — principal lands in the exporter's USD balance.
            loan = services.create_loan(
                broker.seed, exporter.seed, pool.loan_broker_id, principal, data=_hex(invoice.reference)
            )
            if not loan.validated or loan.engine_result != "tesSUCCESS":
                return Response(
                    {"detail": f"Loan origination not validated: {loan.engine_result}"},
                    status=status.HTTP_502_BAD_GATEWAY,
                )

            # 2. Payout currency: USD direct, or MXN via on-chain FX.
            if invoice.payout_currency == Invoice.Currency.MXN:
                conv = services.convert_currency(exporter.seed, pool.issuer_address, usd, principal, mxn)
                if not conv.validated or conv.engine_result != "tesSUCCESS" or not conv.delivered:
                    return Response(
                        {"detail": f"FX conversion not validated: {conv.engine_result}"},
                        status=status.HTTP_502_BAD_GATEWAY,
                    )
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
        except Exception as exc:  # XRPL / network failure
            return Response(
                {"detail": f"On-chain financing failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        # Notified factoring: assign a dedicated USD virtual collection account
        # the buyer remits to, and "send" the notice of assignment (mocked fiat).
        # The holdback (face − advance) is released to the exporter at settlement.
        invoice.status = Invoice.Status.FINANCED
        invoice.financed_amount = principal
        invoice.loan_id = loan.created_id or ""
        invoice.financing_tx_hash = loan.tx_hash
        invoice.collection_account = f"FLOAT-USD-{uuid4().hex[:8].upper()}"
        invoice.notice_sent = True
        invoice.holdback_amount = (invoice.amount - principal).quantize(Decimal("0.01"))
        invoice.save()

        return Response(
            {
                "invoice": InvoiceSerializer(invoice).data,
                "principal_usd": str(principal),
                "payout_currency": invoice.payout_currency,
                "payout_amount": str(invoice.payout_amount),
                "collection_account": invoice.collection_account,
                "holdback_amount": str(invoice.holdback_amount),
                "fx": fx,
                "loan": {
                    "loan_id": loan.created_id,
                    "tx_hash": loan.tx_hash,
                    "explorer_url": _tx_url(loan.tx_hash),
                    "broker_id": pool.loan_broker_id,
                    "vault_id": pool.vault_id,
                },
                "exporter_address": exporter.address,
                "exporter_balance_usd": str(exporter_usd),
                "exporter_balance_mxn": str(exporter_mxn),
                "network": settings.XRPL_NETWORK,
                "ledger_index": loan.raw.get("ledger_index"),
                "validated": loan.validated,
            }
        )

    @action(detail=True, methods=["post"])
    def settle(self, request, pk=None):
        """
        Maturity: the US buyer pays the invoice; the exporter repays the loan, which
        returns principal + interest to the vault — i.e. yield to the lenders.
        """
        invoice = self.get_object()
        if invoice.status != Invoice.Status.FINANCED:
            return Response(
                {"detail": f"Invoice is not awaiting settlement (status: {invoice.status})."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not invoice.loan_id:
            return Response(
                {"detail": "Invoice has no on-chain loan to repay."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        pool = LendingPool.current()
        usd = settings.XRPL_STABLECOIN_CURRENCY
        try:
            buyer = XrplWallet.objects.get(label="buyer")
            exporter = XrplWallet.objects.get(address=invoice.creditor_address)
        except XrplWallet.DoesNotExist:
            return Response(
                {"detail": "Buyer or exporter wallet not found."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        vault_before = services.vault_info(pool.vault_id) or {}
        loan_node = services.loan_info(invoice.loan_id)
        repay = _loan_repayment(loan_node, invoice.financed_amount or Decimal("0"))

        try:
            # Buyer pays the invoice face to the exporter (funds the repayment).
            services.send_iou(buyer.seed, exporter.address, usd, pool.issuer_address, invoice.amount)
            # Exporter repays the loan → principal + interest back into the vault.
            rep = services.loan_pay(exporter.seed, invoice.loan_id, usd, pool.issuer_address, repay)
            if not rep.validated or rep.engine_result != "tesSUCCESS":
                return Response(
                    {"detail": f"Loan repayment not validated: {rep.engine_result}"},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            vault_after = services.vault_info(pool.vault_id) or {}
        except Exception as exc:
            return Response(
                {"detail": f"Settlement failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        invoice.status = Invoice.Status.SETTLED
        invoice.settlement_tx_hash = rep.tx_hash

        # If the receivable was tokenized and pledged, release the collateral back
        # to the exporter on repayment (best-effort; needs cancel_after to have
        # passed — in the demo the pledge uses a short window).
        collateral_release = None
        if invoice.collateral_status == Invoice.Collateral.PLEDGED and invoice.escrow_sequence:
            try:
                rel = services.cancel_mpt_escrow(
                    exporter.seed, invoice.escrow_owner_address, invoice.escrow_sequence
                )
                if rel.validated and rel.engine_result == "tesSUCCESS":
                    invoice.collateral_status = Invoice.Collateral.RELEASED
                    invoice.collateral_tx_hash = rel.tx_hash
                    collateral_release = {
                        "released_shares": invoice.pledged_shares,
                        "tx_hash": rel.tx_hash,
                        "explorer_url": _tx_url(rel.tx_hash),
                    }
            except Exception:
                collateral_release = {"pending": "collateral still locked until maturity (cancel_after)"}
        invoice.save()

        def _f(v, key):
            return v.get(key) if v else None

        return Response(
            {
                "invoice": InvoiceSerializer(invoice).data,
                "repayment_usd": str(repay),
                "repayment_tx_hash": rep.tx_hash,
                "explorer_url": _tx_url(rep.tx_hash),
                # Mock off-ramp of the holdback (face − advance) to the exporter's CLABE.
                "holdback_released": str(invoice.holdback_amount or 0),
                "holdback_currency": "USD",
                # available rises as the loan is repaid (capital recycles); total
                # rises by the interest (yield accrued to the lender pool).
                "pool_available_before": _f(vault_before, "assets_available"),
                "pool_available_after": _f(vault_after, "assets_available"),
                "pool_tvl_after": _f(vault_after, "assets_total"),
                "collateral_release": collateral_release,
                "network": settings.XRPL_NETWORK,
                "validated": rep.validated,
            }
        )

    # ----------------------------------------------------------------------
    # Tokenized receivable + fractional share collateral (XLS-33 MPT in Escrow).
    # ----------------------------------------------------------------------

    @action(detail=True, methods=["post"])
    def tokenize(self, request, pk=None):
        """
        Tokenize this receivable into shares and pledge a FRACTION of them to the
        pool as collateral — the exporter keeps the rest as retained interest.

        Body (all optional):
          shares               total shares to mint               (default 100)
          pledge_fraction      share given to the pool as collateral (default = advance_rate)
          cancel_after_seconds how long the pledge is locked        (default 60; = maturity in prod)
        """
        invoice = self.get_object()
        if invoice.collateral_status != Invoice.Collateral.NONE:
            return Response(
                {"detail": f"Already tokenized (status: {invoice.collateral_status})."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not invoice.creditor_address:
            return Response({"detail": "Invoice has no creditor_address."}, status=status.HTTP_400_BAD_REQUEST)

        pool = LendingPool.current()
        if not pool:
            return Response({"detail": "Demo not seeded."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        try:
            issuer = XrplWallet.objects.get(label="issuer")
            broker = XrplWallet.objects.get(label="broker")
            exporter = XrplWallet.objects.get(address=invoice.creditor_address)
        except XrplWallet.DoesNotExist:
            return Response({"detail": "issuer/broker/exporter wallet not managed here."},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)

        total = int(request.data.get("shares", 100))
        try:
            frac = Decimal(str(request.data.get("pledge_fraction", invoice.advance_rate)))
        except Exception:
            frac = invoice.advance_rate
        pledged = max(1, min(total, int((Decimal(total) * frac).to_integral_value())))
        retained = total - pledged
        # cancel_after must be comfortably ahead of ledger close time (a too-short
        # window is rejected with tecNO_PERMISSION); 60s is the safe floor.
        cancel_after = max(60, int(request.data.get("cancel_after_seconds", 60)))

        meta = json.dumps({  # XLS-89d so explorers can discover the receivable token
            "ticker": "FLINV", "name": f"Float receivable {invoice.reference}",
            "desc": f"Tokenized export receivable {invoice.reference} ({invoice.amount} {invoice.currency})",
            "asset_class": "rwa", "issuer_name": "Float",
        }).encode("utf-8").hex().upper()

        try:
            tok = services.create_invoice_token(issuer.seed, exporter.address, exporter.seed, total, metadata=meta)
            if not tok.created_id:
                return Response({"detail": f"Tokenization failed: {tok.engine_result}"},
                                status=status.HTTP_502_BAD_GATEWAY)
            issuance_id = tok.created_id
            # The pool must opt in to receive the shares if it ever claims them.
            services.authorize_mpt(broker.seed, issuance_id)
            condition, fulfillment = services.make_condition()
            esc = services.escrow_mpt(
                exporter.seed, broker.address, issuance_id, pledged, condition, cancel_after_seconds=cancel_after
            )
            if not esc.validated or esc.engine_result != "tesSUCCESS" or esc.sequence is None:
                return Response({"detail": f"Pledge escrow failed: {esc.engine_result}"},
                                status=status.HTTP_502_BAD_GATEWAY)
            kept = services.mpt_balance(exporter.address, issuance_id)
        except Exception as exc:
            return Response({"detail": f"On-chain tokenization failed: {exc}"},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)

        invoice.token_issuance_id = issuance_id
        invoice.total_shares = total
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

        return Response({
            "invoice": InvoiceSerializer(invoice).data,
            "issuance_id": issuance_id,
            "total_shares": total,
            "pledged_shares": pledged,
            "retained_shares": retained,
            "exporter_kept_shares": str(kept),
            "pledge_fraction": str(frac),
            "escrow": {
                "owner": exporter.address,
                "destination": broker.address,
                "sequence": esc.sequence,
                "condition": condition,
                "cancel_after_seconds": cancel_after,
                "tokenize_tx": _tx_url(tok.tx_hash),
                "pledge_tx": _tx_url(esc.tx_hash),
            },
            "network": settings.XRPL_NETWORK,
        })

    @action(detail=True, methods=["post"], url_path="collateral/claim")
    def claim_collateral(self, request, pk=None):
        """Default path: the pool reveals the fulfillment and finishes the escrow,
        taking ownership of the pledged shares (the collateral)."""
        invoice = self.get_object()
        if invoice.collateral_status != Invoice.Collateral.PLEDGED:
            return Response({"detail": f"No pledged collateral (status: {invoice.collateral_status})."},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            broker = XrplWallet.objects.get(label="broker")
        except XrplWallet.DoesNotExist:
            return Response({"detail": "broker wallet not found."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        try:
            fin = services.finish_mpt_escrow(
                broker.seed, invoice.escrow_owner_address, invoice.escrow_sequence,
                invoice.escrow_condition, invoice.escrow_fulfillment,
            )
            if not fin.validated or fin.engine_result != "tesSUCCESS":
                return Response({"detail": f"Claim failed: {fin.engine_result}"}, status=status.HTTP_502_BAD_GATEWAY)
            pool_shares = services.mpt_balance(broker.address, invoice.token_issuance_id)
        except Exception as exc:
            return Response({"detail": f"Claim failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        invoice.collateral_status = Invoice.Collateral.CLAIMED
        invoice.collateral_tx_hash = fin.tx_hash
        invoice.save()
        return Response({
            "invoice": InvoiceSerializer(invoice).data,
            "claimed_shares": invoice.pledged_shares,
            "pool_shares_now": str(pool_shares),
            "tx_hash": fin.tx_hash,
            "explorer_url": _tx_url(fin.tx_hash),
        })

    @action(detail=True, methods=["post"], url_path="collateral/release")
    def release_collateral(self, request, pk=None):
        """Repay path: after the lock window, the exporter cancels the escrow and
        reclaims the pledged shares (collateral released)."""
        invoice = self.get_object()
        if invoice.collateral_status != Invoice.Collateral.PLEDGED:
            return Response({"detail": f"No pledged collateral (status: {invoice.collateral_status})."},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            exporter = XrplWallet.objects.get(address=invoice.escrow_owner_address)
        except XrplWallet.DoesNotExist:
            return Response({"detail": "exporter wallet not found."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        try:
            rel = services.cancel_mpt_escrow(exporter.seed, invoice.escrow_owner_address, invoice.escrow_sequence)
            if not rel.validated or rel.engine_result != "tesSUCCESS":
                return Response(
                    {"detail": f"Release failed (still locked until cancel_after?): {rel.engine_result}"},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            kept = services.mpt_balance(exporter.address, invoice.token_issuance_id)
        except Exception as exc:
            return Response({"detail": f"Release failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        invoice.collateral_status = Invoice.Collateral.RELEASED
        invoice.collateral_tx_hash = rel.tx_hash
        invoice.save()
        return Response({
            "invoice": InvoiceSerializer(invoice).data,
            "released_shares": invoice.pledged_shares,
            "exporter_shares_now": str(kept),
            "tx_hash": rel.tx_hash,
            "explorer_url": _tx_url(rel.tx_hash),
        })
