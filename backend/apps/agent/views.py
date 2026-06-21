"""
REST API for the autonomous agent.

    GET   /api/agent/status/        policy + stats + latest decisions
    GET   /api/agent/decisions/     full decision log (audit trail)
    POST  /api/agent/tick/          run ONE evaluation cycle now (demo trigger)
    POST  /api/agent/policy/        update guardrails (kill switch, limits, hurdle)
"""
from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.invoices.models import Invoice

from . import engine
from .models import AgentDecision, AgentPolicy
from .serializers import AgentDecisionSerializer, AgentPolicySerializer


def _as_bool(v):
    """Parse a JSON/string boolean. ``bool("false")`` is ``True`` in Python, so
    the kill switch couldn't be disabled via ``false``/"false". Treat a value as
    True only for real ``True`` or truthy strings; everything else is False."""
    return v is True or (isinstance(v, str) and v.strip().lower() in {"true", "1", "yes", "on"})


_EDITABLE = {
    "enabled": bool,
    "require_kyc": bool,
    "require_spread": bool,
    "min_score": Decimal,
    "max_advance_per_invoice": Decimal,
    "max_advance_per_cycle": Decimal,
    "pool_cost_apr": Decimal,
    "recovery_rate": Decimal,
}


def _stats() -> dict:
    qs = AgentDecision.objects.all()
    funded = qs.filter(action=AgentDecision.Action.ACTED)
    total = sum((d.amount or Decimal("0")) for d in funded)
    settled = qs.filter(action=AgentDecision.Action.SETTLED)
    settled_total = sum((d.amount or Decimal("0")) for d in settled)
    return {
        "decisions_total": qs.count(),
        "funded_count": funded.count(),
        "funded_total_usd": str(total),
        "settled_count": settled.count(),
        "settled_total_usd": str(settled_total),
        "drafts_waiting": Invoice.objects.filter(status=Invoice.Status.DRAFT).count(),
        "matured_waiting": Invoice.objects.filter(
            status=Invoice.Status.FINANCED, due_date__lte=timezone.now().date()
        ).count(),
        "blocked_count": qs.filter(action=AgentDecision.Action.BLOCKED).count(),
    }


@api_view(["GET"])
def agent_status(_request):
    policy = AgentPolicy.load()
    latest = AgentDecision.objects.all()[:20]
    return Response({
        "policy": AgentPolicySerializer(policy).data,
        "stats": _stats(),
        "network": settings.XRPL_NETWORK,
        "latest_decisions": AgentDecisionSerializer(latest, many=True).data,
    })


class DecisionListView(generics.ListAPIView):
    queryset = AgentDecision.objects.all()
    serializer_class = AgentDecisionSerializer


@api_view(["POST"])
def agent_tick(_request):
    """Run a single agent cycle synchronously (the demo's manual trigger)."""
    summary = engine.run_cycle(trigger="tick")
    decisions = AgentDecision.objects.filter(id__in=summary.get("decision_ids", []))
    return Response({
        "summary": summary,
        "decisions": AgentDecisionSerializer(decisions, many=True).data,
        "stats": _stats(),
    })


@api_view(["POST"])
def agent_policy(request):
    """Update the agent's guardrails. Accepts any subset of editable fields."""
    policy = AgentPolicy.load()
    changed = []
    for field, caster in _EDITABLE.items():
        if field not in request.data:
            continue
        raw = request.data[field]
        try:
            value = _as_bool(raw) if caster is bool else Decimal(str(raw))
        except (InvalidOperation, ValueError):
            return Response({"detail": f"{field} is invalid."}, status=status.HTTP_400_BAD_REQUEST)
        setattr(policy, field, value)
        changed.append(field)
    policy.save()
    return Response({"policy": AgentPolicySerializer(policy).data, "changed": changed})
