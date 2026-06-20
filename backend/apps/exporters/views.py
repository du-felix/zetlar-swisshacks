"""
Exporter onboarding API — the customer's path from signup to first financing.

Thin DRF views over the XRPL boundary (``apps.xrpl_gateway.services``). The
fiat/KYB legs are MOCKED for the demo (sanctions/KYB always pass); every
on-chain leg is REAL: a faucet-funded custodial wallet at signup, trust lines +
an XLS-70 KYC credential at verification.

    GET  /api/exporters/                list exporters
    POST /api/exporters/signup/         create exporter + custodial wallet
    GET  /api/exporters/<id>/           one exporter
    POST /api/exporters/<id>/kyc/       trust lines + on-chain KYC credential
    POST /api/exporters/<id>/bank/      connect payout bank (CLABE) → onboarded
"""
from __future__ import annotations

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import LendingPool, XrplWallet

from .models import Exporter
from .serializers import BankSerializer, ExporterSerializer, SignupSerializer


def _serialized(exporter: Exporter) -> dict:
    return ExporterSerializer(exporter).data


@api_view(["GET"])
def exporter_list(_request):
    qs = Exporter.objects.order_by("-created_at")
    return Response(ExporterSerializer(qs, many=True).data)


@api_view(["GET"])
def exporter_detail(_request, pk: int):
    exporter = get_object_or_404(Exporter, pk=pk)
    return Response(_serialized(exporter))


@api_view(["POST"])
def signup(request):
    """
    Stage 0 — sign up. Create the exporter record and a custodial XRPL wallet
    (faucet-funded on Devnet). KYC stays ``pending`` until /kyc/ runs.
    """
    req = SignupSerializer(data=request.data)
    req.is_valid(raise_exception=True)

    try:
        funded = services.create_funded_wallet()
    except Exception as exc:  # faucet rate-limit / network blip
        return Response(
            {
                "detail": "Faucet funding failed — the public Devnet faucet is "
                "rate-limited. Wait a few seconds and try again.",
                "error": str(exc),
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    rfc = req.validated_data["rfc"].strip().upper()
    exporter = Exporter.objects.create(
        name=req.validated_data["name"].strip(),
        rfc=rfc,
        email=req.validated_data["email"].strip(),
        wallet_address=funded.address,
        seed=funded.seed,
        kyc_status=Exporter.KycStatus.PENDING,
    )
    # Also register the custodial wallet in XrplWallet — the canonical seed store
    # the on-chain finance/settle flow looks the exporter's seed up in (by address).
    XrplWallet.objects.create(
        label=f"exporter:{rfc}"[:100],
        address=funded.address,
        seed=funded.seed,
        public_key=funded.public_key,
        network=settings.XRPL_NETWORK,
    )
    return Response(_serialized(exporter), status=status.HTTP_201_CREATED)


@api_view(["POST"])
def run_kyc(request, pk: int):
    """
    Stage 1 — KYB/KYC. Mock the off-chain checks (KYB + sanctions always pass),
    then do the REAL on-chain work:

      1. Set USD + MXN trust lines on the exporter wallet (so it can hold tokens).
      2. Issuer writes an XLS-70 KYC credential to the wallet; exporter accepts it.

    On success: kyc_status="verified", credential_tx = the CredentialCreate hash.
    """
    exporter = get_object_or_404(Exporter, pk=pk)
    if not exporter.seed or not exporter.wallet_address:
        return Response(
            {"detail": "Exporter has no custodial wallet — re-run signup."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    pool = LendingPool.current()
    issuer_address = pool.issuer_address if pool else None
    try:
        issuer = XrplWallet.objects.get(label="issuer")
    except XrplWallet.DoesNotExist:
        return Response(
            {"detail": "Issuer wallet not found — run `python manage.py seed_demo`."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    issuer_address = issuer_address or issuer.address

    usd = settings.XRPL_STABLECOIN_CURRENCY
    mxn = settings.XRPL_LOCAL_CURRENCY
    try:
        # 1. Trust lines for both demo tokens.
        services.set_trust_line(exporter.seed, usd, issuer_address)
        services.set_trust_line(exporter.seed, mxn, issuer_address)

        # 2. On-chain KYC credential (XLS-70): issuer attests, exporter accepts.
        cred = services.issue_credential(issuer.seed, exporter.wallet_address)
        if not cred.validated or cred.engine_result != "tesSUCCESS":
            return Response(
                {"detail": f"Credential issuance not validated: {cred.engine_result}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        services.accept_credential(exporter.seed, issuer_address)
    except Exception as exc:  # XRPL / network failure
        return Response(
            {"detail": f"On-chain KYC failed: {exc}"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    exporter.kyc_status = Exporter.KycStatus.VERIFIED
    exporter.credential_tx = cred.tx_hash
    exporter.save(update_fields=["kyc_status", "credential_tx"])
    return Response(_serialized(exporter))


@api_view(["POST"])
def connect_bank(request, pk: int):
    """
    Stage 1 (cont.) — connect the payout bank. Mock CLABE capture; marks the
    exporter onboarded so they can submit invoices and accept offers.
    """
    exporter = get_object_or_404(Exporter, pk=pk)
    req = BankSerializer(data=request.data)
    req.is_valid(raise_exception=True)

    exporter.bank_clabe = req.validated_data["clabe"].strip()
    exporter.onboarding_complete = True
    exporter.save(update_fields=["bank_clabe", "onboarding_complete"])
    return Response(_serialized(exporter))
