"""
HTTP API for the XRPL gateway.

Custodial pattern: the backend holds Testnet seeds and signs on behalf of the
caller. Seeds NEVER leave the server. Endpoints:

    GET  /api/xrpl/status/                  ledger/server status
    GET  /api/xrpl/wallets/                 list managed wallets
    POST /api/xrpl/wallets/                 create + faucet-fund a new wallet
    GET  /api/xrpl/accounts/<address>/      live balance from the ledger
    POST /api/xrpl/payments/                send XRP  {source_address, destination, amount_xrp}
"""
from decimal import Decimal, InvalidOperation

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from . import services
from .models import OnChainPayment, XrplWallet
from .serializers import OnChainPaymentSerializer, XrplWalletSerializer


@api_view(["GET"])
def server_status(_request):
    return Response(services.server_info())


@api_view(["GET", "POST"])
def wallets(request):
    if request.method == "GET":
        qs = XrplWallet.objects.order_by("-created_at")
        return Response(XrplWalletSerializer(qs, many=True).data)

    # POST — create and faucet-fund a new Testnet wallet.
    try:
        funded = services.create_funded_wallet()
    except Exception as exc:  # faucet rate-limit / network
        return Response(
            {
                "detail": "Faucet funding failed — the public Testnet faucet is "
                "rate-limited. Wait a few seconds and try again.",
                "error": str(exc),
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    wallet = XrplWallet.objects.create(
        label=request.data.get("label", ""),
        address=funded.address,
        seed=funded.seed,
        public_key=funded.public_key,
        network="testnet",
    )
    data = XrplWalletSerializer(wallet).data
    data["balance_xrp"] = str(funded.balance_xrp)
    return Response(data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def account_balance(_request, address: str):
    data = services.account_info(address)
    if data is None:
        return Response(
            {"address": address, "funded": False, "balance_xrp": "0"},
            status=status.HTTP_404_NOT_FOUND,
        )
    return Response(
        {
            "address": address,
            "funded": True,
            "balance_xrp": str(services.xrp_balance(address)),
            "sequence": data.get("Sequence"),
        }
    )


@api_view(["POST"])
def send_payment(request):
    source_address = request.data.get("source_address")
    destination = request.data.get("destination")
    raw_amount = request.data.get("amount_xrp")

    if not (source_address and destination and raw_amount is not None):
        return Response(
            {"detail": "source_address, destination and amount_xrp are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        amount = Decimal(str(raw_amount))
    except (InvalidOperation, ValueError):
        return Response({"detail": "amount_xrp must be numeric."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        wallet = XrplWallet.objects.get(address=source_address)
    except XrplWallet.DoesNotExist:
        return Response(
            {"detail": f"No managed wallet for {source_address}."},
            status=status.HTTP_404_NOT_FOUND,
        )

    result = services.send_xrp(wallet.seed, destination, amount)
    payment = OnChainPayment.objects.create(
        tx_hash=result.tx_hash,
        sender=source_address,
        destination=destination,
        amount=amount,
        currency="XRP",
        status=OnChainPayment.Status.VALIDATED if result.validated else OnChainPayment.Status.FAILED,
        engine_result=result.engine_result,
        raw_result=result.raw,
    )
    return Response(OnChainPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)
