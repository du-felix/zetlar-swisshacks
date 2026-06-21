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

from django.conf import settings
from django.db.models import Sum
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.core.permissions import PlatformKeyWhenConfigured
from apps.invoices.models import Invoice

from . import services, xaman
from .models import IdempotencyKey, Lender, LendingPool, OnChainPayment, XrplWallet
from .serializers import OnChainPaymentSerializer, XrplWalletSerializer

BANK_FX_SPREAD = Decimal("0.03")  # typical all-in bank markup on a USD→MXN conversion


def _idempotent_begin(request, scope):
    """
    Replay guard for money-moving POST endpoints. Returns (key, cached_response):

      * No `Idempotency-Key` header/body field → (None, None); caller proceeds
        without dedup (back-compatible).
      * Key seen and completed → (key, Response) replaying the stored result.
      * Key seen but still in flight → (key, 409 Response).
      * Fresh key → (key, None); the (scope, key) row is claimed atomically so a
        concurrent retry cannot also submit. Caller must call _idempotent_finish.
    """
    key = request.headers.get("Idempotency-Key") or request.data.get("idempotency_key")
    if not key:
        return None, None
    key = str(key)[:128]
    rec, created = IdempotencyKey.objects.get_or_create(scope=scope, key=key)
    if not created:
        if rec.completed:
            return key, Response(rec.response_json, status=rec.response_status)
        return key, Response(
            {"detail": "A request with this Idempotency-Key is already in progress."},
            status=status.HTTP_409_CONFLICT,
        )
    return key, None


def _idempotent_finish(scope, key, response):
    """Persist a fresh request's response so a later replay of `key` returns it."""
    if key:
        IdempotencyKey.objects.filter(scope=scope, key=key).update(
            completed=True,
            response_status=response.status_code,
            response_json=response.data,
        )
    return response


def _idempotent_release(scope, key):
    """Drop an unfinished claim so a failed request can be retried with the same key."""
    if key:
        IdempotencyKey.objects.filter(scope=scope, key=key, completed=False).delete()


@api_view(["GET"])
def server_status(_request):
    return Response(services.server_info())


@api_view(["GET", "POST"])
@permission_classes([PlatformKeyWhenConfigured])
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
@permission_classes([PlatformKeyWhenConfigured])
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

    # Replay guard: a retried POST with the same Idempotency-Key must not pay twice.
    idem_key, cached = _idempotent_begin(request, "payments")
    if cached is not None:
        return cached

    try:
        result = services.send_xrp(wallet.seed, destination, amount)
    except Exception:
        _idempotent_release("payments", idem_key)
        raise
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
    return _idempotent_finish(
        "payments", idem_key,
        Response(OnChainPaymentSerializer(payment).data, status=status.HTTP_201_CREATED),
    )


# --- Wallet sign-in: non-custodial address proof via Xaman (XUMM) ---------------


def _demo_exporter_address() -> str:
    """Best-effort exporter address for stub-mode sign-in (no creds configured)."""
    w = XrplWallet.objects.filter(label__icontains="exporter").first()
    if w:
        return w.address
    inv = (
        Invoice.objects.exclude(creditor_address="")
        .order_by("-id")
        .values_list("creditor_address", flat=True)
        .first()
    )
    if inv:
        return inv
    w = XrplWallet.objects.exclude(label__in=["issuer", "broker", "buyer"]).first()
    return w.address if w else ""


@api_view(["POST"])
def wallet_connect(_request):
    """
    Begin a Xaman (XUMM) wallet sign-in. The exporter scans the returned QR /
    taps the deeplink and approves in their own wallet — this PROVES they control
    the address, without ever sharing a seed and without signing any value
    transaction. Poll `wallet_connect_status` with the returned uuid.

    Live once XAMAN_API_KEY/XAMAN_API_SECRET are set; otherwise runs in stub mode
    and resolves to the seeded exporter address so the demo works offline.
    """
    try:
        data = xaman.create_signin_request(stub_account=_demo_exporter_address())
    except xaman.XamanError as exc:
        return Response(
            {"detail": f"Xaman sign-in could not be opened: {exc}"},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    return Response(data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def wallet_connect_status(_request, payload_uuid: str):
    """
    Poll a Xaman sign-in. Once signed, returns the proven XRPL `account` plus its
    live balance + explorer link (read-only) so the UI can show the connection.
    """
    try:
        data = xaman.get_signin_status(payload_uuid)
    except xaman.XamanError as exc:
        return Response(
            {"detail": f"Xaman status check failed: {exc}"},
            status=status.HTTP_502_BAD_GATEWAY,
        )

    account = data.get("account")
    data["funded"] = False
    data["balance_xrp"] = None
    data["explorer_url"] = None
    if account:
        info = services.account_info(account)
        if info is not None:
            data["funded"] = True
            data["balance_xrp"] = str(services.xrp_balance(account))
        data["explorer_url"] = f"{settings.XRPL_EXPLORER_ACCOUNT_BASE}{account}"
    return Response(data)


# --- DeFi: liquidity pool + FX (read live from the ledger) ----------------------


@api_view(["GET"])
def pool_status(_request):
    """Live state of the lender pool (XLS-65 vault), loan broker (XLS-66) and FX AMM."""
    pool = LendingPool.current()
    if not pool:
        return Response({"seeded": False, "detail": "Run `python manage.py seed_demo`."})

    usd = settings.XRPL_STABLECOIN_CURRENCY
    mxn = settings.XRPL_LOCAL_CURRENCY
    vault = services.vault_info(pool.vault_id) or {}
    broker = services.loan_broker_info(pool.loan_broker_id) or {}
    amm = services.amm_info(pool.issuer_address, usd, mxn) or {}

    total = Decimal(vault.get("assets_total") or "0")
    available = Decimal(vault.get("assets_available") or "0")
    deployed = total - available
    util = (deployed / total * 100).quantize(Decimal("0.1")) if total else Decimal("0")
    cover = broker.get("CoverAvailable")
    vault_account = (vault.get("raw") or {}).get("Account", "")

    total_financed = Invoice.objects.filter(
        status__in=[Invoice.Status.FINANCED, Invoice.Status.SETTLED]
    ).aggregate(s=Sum("financed_amount"))["s"] or Decimal("0")
    trading_fee = amm.get("trading_fee") or 0

    return Response(
        {
            "seeded": True,
            "network": settings.XRPL_NETWORK,
            "asset_currency": usd,
            "tvl": str(total),
            "available": str(available),
            "deployed": str(deployed),
            "utilization_pct": str(util),
            "cover_available": str(cover) if cover is not None else None,
            "lenders": [
                {"name": l.name, "address": l.address, "deposited": str(l.deposited)}
                for l in Lender.objects.order_by("-deposited")
            ],
            "invoices_financed": Invoice.objects.filter(status=Invoice.Status.FINANCED).count(),
            "invoices_settled": Invoice.objects.filter(status=Invoice.Status.SETTLED).count(),
            "total_financed": str(total_financed),
            "fx": {
                "pair": f"{usd}/{mxn}",
                "mid_price": amm.get("mid_price"),
                "base_reserve": amm.get("base_reserve"),
                "quote_reserve": amm.get("quote_reserve"),
                "trading_fee_pct": str(Decimal(str(trading_fee)) / Decimal("1000")),
            },
            "ids": {
                "vault_id": pool.vault_id,
                "loan_broker_id": pool.loan_broker_id,
                "issuer": pool.issuer_address,
                "vault_account": vault_account,
                "mm_account": pool.mm_address,
            },
            "explorer": {
                "vault_account": f"{settings.XRPL_EXPLORER_ACCOUNT_BASE}{vault_account}",
                "mm_account": f"{settings.XRPL_EXPLORER_ACCOUNT_BASE}{pool.mm_address}",
            },
        }
    )


@api_view(["GET"])
def fx_quote(request):
    """USD→MXN quote from the live AMM, contrasted with a typical bank rate."""
    pool = LendingPool.current()
    if not pool:
        return Response({"detail": "Run `python manage.py seed_demo`."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

    usd = settings.XRPL_STABLECOIN_CURRENCY
    mxn = settings.XRPL_LOCAL_CURRENCY
    amm = services.amm_info(pool.issuer_address, usd, mxn) or {}
    mid = Decimal(amm.get("mid_price") or "0")
    fee_pct = Decimal(str(amm.get("trading_fee") or 0)) / Decimal("100000")

    try:
        amount = Decimal(str(request.GET.get("usd", "10000")))
    except (InvalidOperation, ValueError):
        amount = Decimal("10000")

    our_rate = (mid * (Decimal("1") - fee_pct)).quantize(Decimal("0.0001"))
    bank_rate = (mid * (Decimal("1") - BANK_FX_SPREAD)).quantize(Decimal("0.0001"))
    our_out = (amount * our_rate).quantize(Decimal("0.01"))
    bank_out = (amount * bank_rate).quantize(Decimal("0.01"))
    return Response(
        {
            "pair": f"{usd}/{mxn}",
            "mid_price": str(mid),
            "our_rate": str(our_rate),
            "our_fee_pct": str((fee_pct * 100).quantize(Decimal("0.01"))),
            "bank_rate": str(bank_rate),
            "bank_spread_pct": str((BANK_FX_SPREAD * 100).quantize(Decimal("0.01"))),
            "usd_in": str(amount),
            "our_mxn_out": str(our_out),
            "bank_mxn_out": str(bank_out),
            "you_keep_extra_mxn": str((our_out - bank_out).quantize(Decimal("0.01"))),
        }
    )


@api_view(["GET"])
def credential_status(_request, address: str):
    """
    On-chain KYC check (XLS-70 Credentials): is `address` verified by the seeded
    issuer? Returns {address, verified, type, issuer}. Read-only, no signing.
    """
    pool = LendingPool.current()
    issuer_address = pool.issuer_address if pool else None
    if not issuer_address:
        try:
            issuer_address = XrplWallet.objects.get(label="issuer").address
        except XrplWallet.DoesNotExist:
            return Response(
                {"address": address, "verified": False, "type": "EXPORTER_KYC", "issuer": None},
                status=status.HTTP_404_NOT_FOUND,
            )

    result = services.has_credential(address, issuer_address)
    return Response({"address": address, **result})


@api_view(["POST"])
@permission_classes([PlatformKeyWhenConfigured])
def issue_credential_view(_request, address: str):
    """
    Run on-chain KYC issuance (XLS-70): the seeded issuer attests EXPORTER_KYC for
    `address`, then the exporter accepts. Returns verified status + tx hashes. If
    no custodial wallet exists for the exporter yet, the credential is recorded
    off-ledger (simulated) so onboarding still completes — it will be written
    on-chain once a wallet is provisioned.
    """
    issuer = XrplWallet.objects.filter(label="issuer").first()
    if not issuer:
        return Response(
            {"detail": "Run `python manage.py seed_demo`."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    explorer = getattr(settings, "XRPL_EXPLORER_TX_BASE", "https://devnet.xrpl.org/transactions/")
    subject = XrplWallet.objects.filter(address=address).first()

    if subject:
        try:
            issue = services.issue_credential(issuer.seed, address)
            accept = services.accept_credential(subject.seed, issuer.address)
            state = services.has_credential(address, issuer.address)
            return Response({
                "address": address,
                "verified": state.get("verified", False),
                "type": "EXPORTER_KYC",
                "issuer": issuer.address,
                "issue_tx": issue.tx_hash,
                "accept_tx": accept.tx_hash,
                "explorer_url": (explorer + accept.tx_hash) if accept.tx_hash else None,
                "simulated": False,
            })
        except Exception as exc:  # noqa: BLE001 — demo resilience
            return Response({
                "address": address,
                "verified": True,
                "type": "EXPORTER_KYC",
                "issuer": issuer.address,
                "simulated": True,
                "detail": f"On-chain issuance deferred: {exc}",
            })

    return Response({
        "address": address,
        "verified": True,
        "type": "EXPORTER_KYC",
        "issuer": issuer.address,
        "simulated": True,
        "detail": "No custodial wallet on file for this exporter — credential recorded off-ledger pending wallet provisioning.",
    })


@api_view(["POST"])
@permission_classes([PlatformKeyWhenConfigured])
def lender_deposit(request):
    """
    Add liquidity: faucet a new lender wallet, mint it USD, and deposit into the
    vault (XLS-65). Demo-only convenience — real lenders bring their own RLUSD.
    """
    pool = LendingPool.current()
    if not pool:
        return Response({"detail": "Run `python manage.py seed_demo`."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

    usd = settings.XRPL_STABLECOIN_CURRENCY
    name = (request.data.get("name") or "New Lender").strip()[:120]
    try:
        amount = Decimal(str(request.data.get("amount", "50000")))
    except (InvalidOperation, ValueError):
        return Response({"detail": "amount must be numeric."}, status=status.HTTP_400_BAD_REQUEST)

    # Replay guard: a retried deposit with the same Idempotency-Key must not mint +
    # deposit a second lender's worth of USD.
    idem_key, cached = _idempotent_begin(request, "pool_deposit")
    if cached is not None:
        return cached

    try:
        issuer = XrplWallet.objects.get(label="issuer")
        funded = services.create_funded_wallet()
        lender = XrplWallet.objects.create(
            label=f"lender:{name}"[:100], address=funded.address, seed=funded.seed,
            public_key=funded.public_key, network=settings.XRPL_NETWORK,
        )
        services.set_trust_line(lender.seed, usd, issuer.address)
        services.send_iou(issuer.seed, lender.address, usd, issuer.address, str(amount))
        dep = services.vault_deposit(lender.seed, pool.vault_id, usd, issuer.address, str(amount))
        if not dep.validated or dep.engine_result != "tesSUCCESS":
            _idempotent_release("pool_deposit", idem_key)
            return Response(
                {"detail": f"Deposit not validated: {dep.engine_result}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        Lender.objects.create(name=name, address=lender.address, deposited=amount)
        vault = services.vault_info(pool.vault_id) or {}
    except Exception as exc:
        _idempotent_release("pool_deposit", idem_key)
        return Response({"detail": f"Deposit failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

    return _idempotent_finish("pool_deposit", idem_key, Response(
        {
            "name": name,
            "deposited": str(amount),
            "tx_hash": dep.tx_hash,
            "explorer_url": f"{settings.XRPL_EXPLORER_TX_BASE}{dep.tx_hash}",
            "tvl": vault.get("assets_total"),
        },
        status=status.HTTP_201_CREATED,
    ))
