from decimal import ROUND_UP, Decimal

from django.conf import settings
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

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

    def perform_create(self, serializer):
        # In the demo the exporter submitting an invoice is our seeded custodial
        # wallet, so default the payout address to it when the client omits one.
        extra = {}
        if not serializer.validated_data.get("creditor_address"):
            exporter = XrplWallet.objects.filter(label="exporter").first()
            if exporter:
                extra["creditor_address"] = exporter.address
        serializer.save(**extra)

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

        invoice.status = Invoice.Status.FINANCED
        invoice.financed_amount = principal
        invoice.loan_id = loan.created_id or ""
        invoice.financing_tx_hash = loan.tx_hash
        invoice.save()

        return Response(
            {
                "invoice": InvoiceSerializer(invoice).data,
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
        invoice.save()

        def _f(v, key):
            return v.get(key) if v else None

        return Response(
            {
                "invoice": InvoiceSerializer(invoice).data,
                "repayment_usd": str(repay),
                "repayment_tx_hash": rep.tx_hash,
                "explorer_url": _tx_url(rep.tx_hash),
                # available rises as the loan is repaid (capital recycles); total
                # rises by the interest (yield accrued to the lender pool).
                "pool_available_before": _f(vault_before, "assets_available"),
                "pool_available_after": _f(vault_after, "assets_available"),
                "pool_tvl_after": _f(vault_after, "assets_total"),
                "network": settings.XRPL_NETWORK,
                "validated": rep.validated,
            }
        )
