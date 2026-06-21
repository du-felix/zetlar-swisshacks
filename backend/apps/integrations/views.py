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
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from django.conf import settings

from apps.core.permissions import PlatformKeyWhenConfigured

from . import registry
from .base import ConnectorConfig
from .pipeline import ingest_invoice
from .models import Connection
from .connectors.belvo import BelvoClient, BelvoConnector, BelvoError


# The connection cards the client onboarding hub shows. Belvo serves two of
# them (bank + SAT); accounting is a separate provider (Facturama et al).
CONNECTION_CARDS = [
    {"connector_key": "belvo_bank", "provider": "belvo", "category": "bank",
     "name": "Bank account", "blurb": "Link your bank to receive advances over SPEI (CLABE).",
     "unlocks": "payouts"},
    {"connector_key": "belvo_sat", "provider": "belvo", "category": "sat",
     "name": "SAT · CFDI", "blurb": "Authorize SAT to import your issued invoices (CFDIs) automatically.",
     "unlocks": "invoices"},
    {"connector_key": "facturama", "provider": "facturama", "category": "accounting",
     "name": "Accounting / e-invoicing", "blurb": "Connect your PAC or accounting tool as an invoice source.",
     "unlocks": "invoices"},
]


def _belvo_creds() -> dict:
    return {
        "secret_id": getattr(settings, "BELVO_SECRET_ID", ""),
        "secret_password": getattr(settings, "BELVO_SECRET_PASSWORD", ""),
        "env": getattr(settings, "BELVO_ENV", "sandbox"),
    }


def _belvo_live() -> bool:
    c = _belvo_creds()
    return bool(c["secret_id"] and c["secret_password"])


@api_view(["GET"])
def connections_list(request):
    """The onboarding hub: every connection card + this tenant's status for it."""
    tenant = request.query_params.get("tenant", "demo")
    existing = {c.connector_key: c for c in Connection.objects.filter(tenant_id=tenant)}
    cards = []
    for card in CONNECTION_CARDS:
        c = existing.get(card["connector_key"])
        cards.append({
            **card,
            "status": c.status if c else "disconnected",
            "label": c.label if c else "",
            "metadata": c.metadata if c else {},
        })
    return Response({"tenant": tenant, "belvo_live": _belvo_live(), "connections": cards})


@api_view(["POST"])
@permission_classes([PlatformKeyWhenConfigured])
def connect(request):
    """Mark a connection connected (after a Belvo link, or a stub connect)."""
    d = request.data or {}
    key = d.get("connector_key")
    if not key:
        return Response({"detail": "connector_key required"}, status=status.HTTP_400_BAD_REQUEST)
    obj, _ = Connection.objects.update_or_create(
        tenant_id=d.get("tenant", "demo"),
        connector_key=key,
        defaults={
            "status": "connected",
            "link_id": d.get("link_id", ""),
            "label": d.get("label", ""),
            "metadata": d.get("metadata", {}) or {},
        },
    )
    return Response(obj.as_dict())


@api_view(["POST"])
@permission_classes([PlatformKeyWhenConfigured])
def disconnect(request):
    d = request.data or {}
    Connection.objects.filter(
        tenant_id=d.get("tenant", "demo"), connector_key=d.get("connector_key", "")
    ).delete()
    return Response({"status": "disconnected", "connector_key": d.get("connector_key", "")})


@api_view(["POST"])
def belvo_widget_token(request):
    """
    A short-lived access token for the Belvo Connect Widget. With no credentials
    we return mode=stub so the client runs the believable mock connect flow.
    """
    if not _belvo_live():
        return Response({"mode": "stub", "access": ""})
    c = _belvo_creds()
    scopes = "read_institutions,write_links,read_links"
    if request.data and request.data.get("category") == "sat":
        scopes = "read_institutions,write_links,read_links,read_fiscal"
    try:
        token = BelvoClient(c["secret_id"], c["secret_password"], env=c["env"]).create_widget_token(scopes)
        return Response({"mode": "live", "access": token.get("access", "")})
    except BelvoError as exc:
        return Response({"mode": "error", "detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)


@api_view(["POST"])
@permission_classes([PlatformKeyWhenConfigured])
def belvo_import(request):
    """
    Pull CFDIs from the tenant's connected invoice source and create Invoice
    records (deduped by CFDI UUID). Only deferred export receivables (financeable)
    are imported; PUE/domestic are skipped. STUB feed unless Belvo is live.
    """
    from apps.invoices.models import Invoice

    d = request.data or {}
    tenant = d.get("tenant", "demo")
    creditor_name = d.get("creditor_name", "")
    connector_key = d.get("connector_key", "belvo_sat")

    row = Connection.objects.filter(tenant_id=tenant, connector_key=connector_key).first()
    live = _belvo_live() and bool(row and row.link_id)
    creds = {**_belvo_creds(), "link_id": (row.link_id if row else "")}
    connector = BelvoConnector(ConnectorConfig(tenant_id=tenant, credentials=creds, live=live))
    try:
        invoices = connector.pull_invoices(limit=50)
    except BelvoError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    imported, skipped = 0, 0
    for inv in invoices:
        if not inv.looks_financeable:
            skipped += 1
            continue
        if inv.uuid and Invoice.objects.filter(cfdi_uuid=inv.uuid).exists():
            skipped += 1
            continue
        base = f"CFDI-{(inv.folio or (inv.uuid[:8] if inv.uuid else inv.external_id) or 'X')}"
        ref, n = base, 1
        while Invoice.objects.filter(reference=ref).exists():
            n += 1
            ref = f"{base}-{n}"
        Invoice.objects.create(
            reference=ref,
            debtor_name=inv.recipient.name or inv.recipient.rfc or "Buyer",
            creditor_name=creditor_name or inv.issuer.name,
            amount=inv.total,
            currency=inv.currency or "USD",
            cfdi_uuid=inv.uuid or "",
            issuer_rfc=inv.issuer.rfc or "",
            receiver_rfc=inv.recipient.rfc or "",
            due_date=inv.due_date,
            debtor_country=inv.recipient.country or "US",
        )
        imported += 1

    # remember the last sync count on the connection card
    if row:
        meta = dict(row.metadata or {})
        meta["last_import"] = imported
        meta["total_imported"] = int(meta.get("total_imported", 0)) + imported
        row.metadata = meta
        row.save(update_fields=["metadata", "updated_at"])

    return Response({"imported": imported, "skipped": skipped, "total": len(invoices)})


@api_view(["GET"])
def belvo_accounts(request):
    """Normalized payout accounts (CLABE) for the tenant's linked bank."""
    tenant = request.query_params.get("tenant", "demo")
    bank = Connection.objects.filter(tenant_id=tenant, connector_key="belvo_bank").first()
    live = _belvo_live() and bool(bank and bank.link_id)
    creds = {**_belvo_creds(), "link_id": (bank.link_id if bank else "")}
    conn = BelvoConnector(ConnectorConfig(tenant_id=tenant, credentials=creds, live=live))
    try:
        accts = conn.list_bank_accounts()
    except BelvoError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    out = [{k: (str(v) if k == "balance_current" else v) for k, v in a.items() if k != "raw"} for a in accts]
    return Response({"accounts": out, "live": live})


@api_view(["GET"])
def connectors(request):
    """The marketplace catalog: every integration, its capabilities + build status."""
    return Response({"connectors": registry.registry_view()})


def _build(key: str, *, live: bool):
    creds: dict = {}
    if key == "belvo":
        # Org credentials + the tenant's consented link id, from the environment.
        # Absent/blank → the connector stays in stub mode (live pull will 0-auth).
        from django.conf import settings
        creds = {
            "secret_id": getattr(settings, "BELVO_SECRET_ID", ""),
            "secret_password": getattr(settings, "BELVO_SECRET_PASSWORD", ""),
            "env": getattr(settings, "BELVO_ENV", "sandbox"),
            "link_id": getattr(settings, "BELVO_LINK_ID", ""),
        }
    cfg = ConnectorConfig(tenant_id="demo", credentials=creds, live=live)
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
@permission_classes([PlatformKeyWhenConfigured])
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
