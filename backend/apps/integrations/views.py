"""
REST surface for the Integration Marketplace.

    GET  /api/integrations/connectors/            → the registry (marketplace catalog)
    POST /api/integrations/<key>/pull/            → pull invoices from a connector,
                                                     underwrite each, return events
    POST /api/integrations/<key>/webhook/         → inbound new-invoice webhook
                                                     (webhookOnNewInvoice)

Thin views: all real work lives in the connector + pipeline (the seams). Pull
runs in STUB mode by default (no partner credentials needed) so the demo and
frontend work offline.
"""
from __future__ import annotations

from dataclasses import asdict

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from . import registry
from .base import ConnectorConfig
from .pipeline import ingest_invoice


@api_view(["GET"])
def connectors(request):
    """The marketplace catalog: every integration, its capabilities + build status."""
    return Response({"connectors": registry.registry_view()})


def _build(key: str, *, live: bool):
    cfg = ConnectorConfig(tenant_id=str("demo"), live=live)
    return registry.build(key, cfg)


def _event_payload(event) -> dict:
    inv = event.invoice
    return {
        "invoice_id": event.invoice_id,
        "uuid": inv.uuid,
        "external_id": inv.external_id,
        "issuer_rfc": inv.issuer.rfc,
        "recipient": inv.recipient.name or inv.recipient.rfc,
        "amount": str(inv.total),
        "currency": inv.currency,
        "is_export": inv.is_export_invoice,
        "data_quality": inv.data_quality.value,
        "decision": event.decision,
        "risk_band": event.risk_band,
        "recommended_advance_rate": event.recommended_advance_rate,
        "verified": event.verified,
        "offerable": event.is_offerable,
        "reasons": event.reasons,
    }


@api_view(["POST"])
def pull(request, key: str):
    """
    Pull invoices from a connector, run each through underwriting, and return the
    resulting financing-eligible events. STUB mode unless ``?live=1``.
    """
    live = request.query_params.get("live") in ("1", "true", "True")
    try:
        conn = _build(key, live=live)
    except KeyError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

    if not conn.authenticate():
        return Response({"detail": "authentication failed"}, status=status.HTTP_502_BAD_GATEWAY)

    invoices = conn.pull_invoices(limit=int(request.query_params.get("limit", 50)))
    results = []
    for inv in invoices:
        # Cheap pre-screen first — don't spend an underwrite on a PUE/settled doc.
        if not inv.looks_financeable:
            results.append({"uuid": inv.uuid, "skipped": "not a deferred open receivable"})
            continue
        event = ingest_invoice(inv)
        results.append(_event_payload(event))

    return Response({"connector": key, "live": live, "count": len(invoices), "results": results})


@api_view(["POST"])
def webhook(request, key: str):
    """Inbound new-invoice webhook → map → underwrite → event (webhookOnNewInvoice)."""
    try:
        conn = _build(key, live=False)
    except KeyError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

    # TODO(live): verify the partner's webhook signature from request.headers here.
    canon = conn.handle_webhook(request.data or {}, headers=dict(request.headers))
    results = []
    for inv in canon:
        if not inv.looks_financeable:
            results.append({"uuid": inv.uuid, "skipped": "not a deferred open receivable"})
            continue
        results.append(_event_payload(ingest_invoice(inv)))
    return Response({"connector": key, "ingested": len(canon), "results": results})
