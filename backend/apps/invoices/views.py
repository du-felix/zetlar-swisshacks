from django.conf import settings
from django.db.models import Count, DecimalField, Q, Sum
from django.db.models.functions import Coalesce
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.xrpl_gateway.models import XrplWallet

from . import collateral, confirmation, financing, notifications
from .collateral import CollateralError
from .financing import FinancingError
from .models import ConfirmationEmail, Invoice
from .pagination import InvoicePagination
from .serializers import InvoiceConfirmationSerializer, InvoiceSerializer

# Lifecycle states an operator (or the agent) might still act on. Terminal states
# (settled / cancelled) are excluded from the default "open" working set.
OPEN_STATES = (Invoice.Status.DRAFT, Invoice.Status.FINANCED)


def _filter_invoices(qs, params):
    """Shared filter logic for both the paginated list and the stats aggregate.

    Query params (all optional):
      status=draft[,financed]  one or more lifecycle states
      queue=open               actionable set only (draft + financed)
      creditor=<exact name>    server-side tenant scoping (no more "ship every row")
      financed_by=agent|manual who originated the advance
      q=<text>                 search reference / buyer / exporter
    """
    statuses = [s for s in (params.get("status") or "").split(",") if s]
    if statuses:
        qs = qs.filter(status__in=statuses)
    if params.get("queue") == "open":
        qs = qs.filter(status__in=OPEN_STATES)
    if creditor := params.get("creditor"):
        # Tolerant match: login personas (e.g. "Aceros de Monterrey") are a
        # case-insensitive prefix of the seeded creditor_name ("Aceros de
        # Monterrey SA"). An exact match would show zero invoices.
        qs = qs.filter(creditor_name__istartswith=creditor)
    if financed_by := params.get("financed_by"):
        qs = qs.filter(financed_by=financed_by)
    if q := (params.get("q") or "").strip():
        qs = qs.filter(
            Q(reference__icontains=q)
            | Q(debtor_name__icontains=q)
            | Q(creditor_name__icontains=q)
        )
    return qs


class InvoiceViewSet(viewsets.ModelViewSet):
    """
    CRUD for invoices plus the two money actions:

      GET  /api/invoices/?status=&queue=&creditor=&q=&page=&limit=   paginated, filtered
      GET  /api/invoices/stats/                                      aggregate counts + sums
      POST /api/invoices/<id>/finance/   originate the advance on-chain
      POST /api/invoices/<id>/settle/    buyer repays at maturity → lender yield

    The actual on-chain logic lives in :mod:`apps.invoices.financing` so the
    autonomous agent funds invoices through the exact same path.
    """

    serializer_class = InvoiceSerializer
    pagination_class = InvoicePagination

    def get_queryset(self):
        return _filter_invoices(Invoice.objects.all(), self.request.query_params).order_by(
            "-created_at"
        )

    @action(detail=False)
    def stats(self, request):
        """Aggregate-first numbers for the cockpit — computed in the DB, not the browser.

        Honours the same filters as the list, so the dashboard header always
        matches the queue beneath it. Returns per-status counts + face-value sums
        and the headline 'open exposure' (draft + financed).
        """
        qs = _filter_invoices(Invoice.objects.all(), request.query_params)
        money = DecimalField(max_digits=20, decimal_places=2)
        by_status = {
            row["status"]: {"count": row["n"], "amount": str(row["total"])}
            for row in qs.values("status").annotate(
                n=Count("id"),
                total=Coalesce(Sum("amount"), 0, output_field=money),
            )
        }
        open_qs = qs.filter(status__in=OPEN_STATES)
        return Response(
            {
                "total": qs.count(),
                "open_count": open_qs.count(),
                "open_exposure": str(
                    open_qs.aggregate(t=Coalesce(Sum("amount"), 0, output_field=money))["t"]
                ),
                "by_status": by_status,
            }
        )

    def perform_create(self, serializer):
        # In the demo the exporter submitting an invoice is our seeded custodial
        # wallet, so default the payout address to it when the client omits one.
        extra = {}
        if not serializer.validated_data.get("creditor_address"):
            exporter = XrplWallet.objects.filter(label="exporter").first()
            if exporter:
                extra["creditor_address"] = exporter.address
        serializer.save(**extra)

    @action(detail=True, methods=["get", "post"], url_path="confirmation")
    def confirmation_envelope(self, request, pk=None):
        """GET current confirmation status, or POST to open/refresh the envelope."""
        invoice = self.get_object()
        if request.method == "POST":
            mode = request.data.get("mode")
            try:
                conf = (
                    confirmation.open_envelope(invoice, mode)
                    if mode
                    else confirmation.open_envelope(invoice)
                )
            except confirmation.ConfirmationError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
            # The /confirm/<token> portal is served by the FRONTEND, not this API.
            base = settings.FRONTEND_BASE_URL
            buyer_link = f"{base}/confirm/{conf.buyer_token}"
            bank_link = f"{base}/confirm/{conf.bank_token}"
            # Auto-deliver each party's link to their own (mock) inbox. The seller
            # never sees these links — only that the requests were sent.
            emails = notifications.send_confirmation_requests(
                invoice, conf, buyer_link=buyer_link, bank_link=bank_link
            )
            return Response(
                {
                    "confirmation": InvoiceConfirmationSerializer(conf).data,
                    "buyer_link": buyer_link,
                    "bank_link": bank_link,
                    "emails": emails,
                },
                status=status.HTTP_201_CREATED,
            )
        conf = getattr(invoice, "confirmation", None)
        if conf is None:
            return Response({"detail": "No confirmation opened."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"confirmation": InvoiceConfirmationSerializer(conf).data})

    @action(detail=False, methods=["get"], url_path="confirmation-outbox")
    def confirmation_outbox(self, request):
        """
        Operator-only view of every (mock) signing e-mail sent to a counterparty,
        including the signing link. The super-admin holds all the codes here — the
        seller only ever sees that the requests went out (see InvoiceDetail).
        """
        emails = (
            ConfirmationEmail.objects.select_related("confirmation__invoice")
            .all()
            .order_by("-sent_at")
        )
        out = []
        for e in emails:
            conf = e.confirmation
            inv = conf.invoice
            signed_at = conf.buyer_signed_at if e.role == "buyer" else conf.bank_signed_at
            signer_name = conf.buyer_signer_name if e.role == "buyer" else conf.bank_signer_name
            out.append({
                "id": e.id,
                "role": e.role,
                "to_name": e.to_name,
                "to_email": e.to_email,
                "subject": e.subject,
                "link": e.link,
                "sent_at": e.sent_at.isoformat(),
                "invoice_reference": inv.reference,
                "buyer_name": inv.debtor_name,
                "seller_name": inv.creditor_name,
                "amount": str(inv.amount),
                "currency": inv.currency,
                "confirmation_status": conf.status,
                "signed": bool(signed_at),
                "signed_at": signed_at.isoformat() if signed_at else None,
                "signer_name": signer_name,
            })
        return Response({"emails": out})

    @action(detail=True, methods=["post"])
    def finance(self, request, pk=None):
        """Advance the exporter against their invoice, on XRPL. See financing.finance_invoice."""
        invoice = self.get_object()
        try:
            result = financing.finance_invoice(invoice, financed_by="manual")
        except FinancingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:  # XRPL / network failure
            return Response(
                {"detail": f"On-chain financing failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})

    @action(detail=True, methods=["post"])
    def settle(self, request, pk=None):
        """Maturity: the US buyer pays; the exporter repays the loan → lender yield."""
        invoice = self.get_object()
        try:
            result = financing.settle_invoice(invoice)
        except FinancingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response(
                {"detail": f"Settlement failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})

    @action(detail=True, methods=["post"], url_path="accept-contract")
    def accept_contract(self, request, pk=None):
        """The US buyer accepts the on-chain financing contract (XLS-70 CredentialAccept)."""
        invoice = self.get_object()
        try:
            result = financing.accept_invoice_contract(invoice)
        except FinancingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response(
                {"detail": f"Contract acceptance failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})

    @action(detail=True, methods=["post"])
    def default(self, request, pk=None):
        """Mark a financed invoice defaulted on-chain → recorded in credit history."""
        invoice = self.get_object()
        try:
            result = financing.default_invoice(invoice)
        except FinancingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response(
                {"detail": f"Default failed: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})

    # --- Fractional share collateral (XLS-33 MPT in Escrow) ---------------------

    @action(detail=True, methods=["post"])
    def tokenize(self, request, pk=None):
        """Tokenize the receivable into shares and pledge a FRACTION to the pool as
        collateral, keeping the rest. Body: {shares?, pledge_fraction?, cancel_after_seconds?}."""
        invoice = self.get_object()
        try:
            result = collateral.tokenize_and_pledge(
                invoice,
                shares=int(request.data.get("shares", 100)),
                pledge_fraction=request.data.get("pledge_fraction"),
                cancel_after_seconds=int(request.data.get("cancel_after_seconds", 60)),
            )
        except CollateralError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response({"detail": f"On-chain tokenization failed: {exc}"},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})

    @action(detail=True, methods=["post"], url_path="collateral/claim")
    def claim_collateral(self, request, pk=None):
        """Default path: the pool finishes the escrow and claims the pledged shares."""
        invoice = self.get_object()
        try:
            result = collateral.claim_collateral(invoice)
        except CollateralError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response({"detail": f"Claim failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})

    @action(detail=True, methods=["post"], url_path="collateral/release")
    def release_collateral(self, request, pk=None):
        """Repay path: the exporter cancels the escrow and reclaims the pledged shares."""
        invoice = self.get_object()
        try:
            result = collateral.release_collateral(invoice)
        except CollateralError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response({"detail": f"Release failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"invoice": InvoiceSerializer(invoice).data, **result})
