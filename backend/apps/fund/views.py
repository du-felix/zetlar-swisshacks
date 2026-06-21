"""
REST API for the structured product (all under /api/fund/).

  GET  /fund/                  full capital-stack state: tranches, leverage,
                               live on-chain capital, projected yields + tail risk
  POST /fund/senior/deposit/   add senior (vault) capital      {name, amount}
  POST /fund/junior/deposit/   add junior (first-loss) capital {name, amount}
  POST /fund/engine/run/       originate a batch on-chain + project the cycle
  GET  /fund/runs/             engine-run history
"""
from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.conf import settings
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.xrpl_gateway.models import Lender, XrplWallet

from . import engine, services
from .models import StructuredPool
from .serializers import EngineRunSerializer, JuniorLenderSerializer, StructuredPoolSerializer


def _tx_url(tx_hash: str) -> str:
    return f"{settings.XRPL_EXPLORER_TX_BASE}{tx_hash}" if tx_hash else ""


def _acct_url(addr: str) -> str:
    return f"{settings.XRPL_EXPLORER_ACCOUNT_BASE}{addr}" if addr else ""


def _amount(request) -> Decimal:
    try:
        amt = Decimal(str(request.data.get("amount"))).quantize(Decimal("0.01"))
    except (InvalidOperation, TypeError):
        raise ValueError("amount must be a number")
    if amt <= 0:
        raise ValueError("amount must be positive")
    return amt


def _stack(pool: StructuredPool) -> dict:
    """Assemble the live capital stack + projection for the UI."""
    senior, junior, raw = services.live_capital(pool)
    proj = engine.project(pool, senior, junior)
    lp = pool.lending_pool

    seniors = [
        {"name": l["name"], "address": l["address"], "deposited": str(l["deposited"])}
        for l in Lender.objects.values("name", "address", "deposited")
    ]
    juniors = JuniorLenderSerializer(pool.junior_lenders.all(), many=True).data

    # Exporter first-loss buffer = the per-invoice holdback (1 − advance_rate).
    exporter_first_loss_pct = (Decimal("1") - pool.advance_rate).quantize(Decimal("0.0001"))

    return {
        "pool": StructuredPoolSerializer(pool).data,
        "network": settings.XRPL_NETWORK,
        "onchain": {
            "vault_id": lp.vault_id,
            "loan_broker_id": lp.loan_broker_id,
            "junior_issuance_id": pool.junior_issuance_id,
            "issuer_address": lp.issuer_address,
            "broker_address": lp.broker_address,
            "broker_explorer_url": _acct_url(lp.broker_address),
        },
        "tranches": {
            "senior": {
                "label": "Senior — protected",
                "capital": str(senior),
                "token": "XLS-65 vault shares (MPT)",
                "coupon_apr": str(pool.senior_coupon_apr),
                "realised_apr": str(proj["senior_apr"]),
                "impairment_prob": str(proj["tail"]["senior_impair_prob"]),
                "lenders": seniors,
            },
            "junior": {
                "label": "Junior — first loss / equity",
                "capital": str(junior),
                "token": "JUNIOR MPT (XLS-33)",
                "issuance_id": pool.junior_issuance_id,
                "target_apr": str(proj["junior_apr"]),
                "compounded_apy": str(proj["junior_apy"]),
                "var95": str(proj["tail"]["junior_var95"]),
                "cvar95": str(proj["tail"]["junior_cvar95"]),
                "wipeout_prob": str(proj["tail"]["junior_wipeout_prob"]),
                "lenders": juniors,
            },
            "exporter": {
                "label": "Exporter — per-invoice holdback",
                "first_loss_pct": str(exporter_first_loss_pct),
                "advance_rate": str(pool.advance_rate),
            },
        },
        "structure": {
            "book_size": str(proj["book_size"]),
            "leverage": str(proj["leverage"]),
            "target_leverage": str(pool.target_leverage),
            "cover_ratio": str(proj["cover_ratio"]),
            "deployed_senior": str(proj["deployed_senior"]),
            "idle_senior": str(proj["idle_senior"]),
            "carry_positive": proj["carry_positive"],
        },
        "waterfall": {
            "gross_income": str(proj["gross_income"]),
            "mgmt_fee": str(proj["mgmt_fee"]),
            "expected_loss": str(proj["expected_loss"]),
            "senior_coupon": str(proj["senior_coupon"]),
            "junior_residual": str(proj["junior_residual"]),
            "junior_roe_cycle": str(proj["junior_roe_cycle"]),
            "cycle_days": pool.cycle_days,
        },
        "stress": {k: str(v) if not isinstance(v, bool) else v for k, v in proj["stress"].items()},
        "broker_cover_raw": raw.get("broker"),
        "runs": EngineRunSerializer(pool.runs.all()[:10], many=True).data,
    }


@api_view(["GET"])
def fund_status(request):
    pool = StructuredPool.current()
    if not pool:
        return Response(
            {"seeded": False, "detail": "No structured pool — run `python manage.py seed_demo --reset`."},
            status=status.HTTP_200_OK,
        )
    return Response({"seeded": True, **_stack(pool)})


@api_view(["POST"])
def senior_deposit(request):
    pool = StructuredPool.current()
    if not pool:
        return Response({"detail": "Not seeded."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    try:
        amount = _amount(request)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    name = request.data.get("name") or "Senior LP"
    try:
        result = services.senior_deposit(pool, name, amount)
    except services.FundError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    except Exception as exc:
        return Response({"detail": f"Senior deposit failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    result["explorer_url"] = _tx_url(result.get("tx_hash", ""))
    return Response({**result, "stack": _stack(pool)})


@api_view(["POST"])
def senior_redeem(request):
    pool = StructuredPool.current()
    if not pool:
        return Response({"detail": "Not seeded."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    custodian = XrplWallet.objects.filter(label="custodian").first()
    lender = (
        Lender.objects.filter(id=request.data.get("lender_id"), address=custodian.address).first()
        if custodian else None
    )
    if not lender:
        return Response({"detail": "Senior investor not found."}, status=status.HTTP_404_NOT_FOUND)
    try:
        amount = _amount(request)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    try:
        result = services.senior_redeem(pool, lender, amount)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except services.FundError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    except Exception as exc:
        return Response({"detail": f"Senior redeem failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    result["explorer_url"] = _tx_url(result.get("tx_hash", ""))
    return Response({**result, "stack": _stack(pool)})


@api_view(["POST"])
def junior_deposit(request):
    pool = StructuredPool.current()
    if not pool:
        return Response({"detail": "Not seeded."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    try:
        amount = _amount(request)
    except ValueError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    name = request.data.get("name") or "Junior LP"
    try:
        result = services.junior_deposit(pool, name, amount)
    except services.FundError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    except Exception as exc:
        return Response({"detail": f"Junior deposit failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    result["cover_explorer_url"] = _tx_url(result.get("cover_tx_hash", ""))
    result["mint_explorer_url"] = _tx_url(result.get("mint_tx_hash", ""))
    return Response({**result, "stack": _stack(pool)})


@api_view(["POST"])
def engine_run(request):
    pool = StructuredPool.current()
    if not pool:
        return Response({"detail": "Not seeded."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    try:
        advances = int(request.data.get("advances", 2))
    except (TypeError, ValueError):
        advances = 2
    advances = max(0, min(advances, 10))  # keep Devnet runs bounded
    try:
        run = services.run_engine(pool, onchain_advances=advances, label=request.data.get("label", ""))
    except Exception as exc:
        return Response({"detail": f"Engine run failed: {exc}"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    data = EngineRunSerializer(run).data
    for loan in data.get("onchain_loans", []):
        loan["explorer_url"] = _tx_url(loan.get("tx_hash", ""))
    return Response({"run": data, "stack": _stack(pool)})


@api_view(["GET"])
def engine_runs(request):
    pool = StructuredPool.current()
    if not pool:
        return Response({"runs": []})
    return Response({"runs": EngineRunSerializer(pool.runs.all()[:50], many=True).data})
