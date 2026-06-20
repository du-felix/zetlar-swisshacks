"""
The connector REGISTRY — the marketplace catalog.

One place that answers: which integrations exist, what each can do, how it
authenticates, how fresh its data is, who in our segment uses it, and whether
it's live / sandbox / planned. Powers the partner-onboarding table and the
"which tools can I connect?" view in the product.

Two kinds of entries:
  • REGISTERED connectors  — code exists; ``factory`` builds an instance.
  • CATALOG-ONLY entries    — on the roadmap; descriptor only, no code yet
                              (so the marketplace can show "request this").

IMPORTANT: ``descriptor.api_verified`` is True ONLY for tools whose public API
we have actually confirmed. Everything else is marked unverified — we never
imply an integration is buildable today when we haven't checked.
"""
from __future__ import annotations

from typing import Callable, Optional

from .base import Connector, ConnectorConfig, ConnectorDescriptor

# A factory builds a live connector instance for a given tenant config.
ConnectorFactory = Callable[[ConnectorConfig], Connector]

_factories: dict[str, ConnectorFactory] = {}
_descriptors: dict[str, ConnectorDescriptor] = {}


def register(descriptor: ConnectorDescriptor, factory: Optional[ConnectorFactory] = None) -> None:
    """
    Add an integration to the catalog. With a ``factory`` it's a usable
    connector; without one it's a roadmap/catalog-only entry.
    """
    _descriptors[descriptor.key] = descriptor
    if factory is not None:
        _factories[descriptor.key] = factory


def build(key: str, config: ConnectorConfig) -> Connector:
    """Instantiate a registered connector for a tenant. Raises if not built yet."""
    if key not in _factories:
        raise KeyError(f"connector '{key}' is catalog-only (no implementation yet)")
    return _factories[key](config)


def descriptor(key: str) -> ConnectorDescriptor:
    return _descriptors[key]


def all_descriptors() -> list[ConnectorDescriptor]:
    """Every catalog entry, registered or not — for the marketplace view."""
    return list(_descriptors.values())


def live_keys() -> list[str]:
    """Keys that have a working implementation (sandbox or live)."""
    return sorted(_factories.keys())


def registry_view() -> list[dict]:
    """JSON-serializable snapshot for the registry API / onboarding table."""
    rows = []
    for d in _descriptors.values():
        rows.append(
            {
                "key": d.key,
                "display_name": d.display_name,
                "category": d.category,
                "auth_type": d.auth_type.value,
                "freshness": d.freshness.value,
                "data_quality": d.data_quality.value,
                "capabilities": {
                    "pull_invoices": d.can_pull_invoices,
                    "pull_status": d.can_pull_status,
                    "push_offer": d.can_push_offer,
                    "webhook": d.can_webhook,
                },
                "segment_coverage": d.segment_coverage,
                "status": d.status,
                "implemented": d.key in _factories,
                "api_verified": d.api_verified,
                "docs_url": d.docs_url,
                "notes": d.notes,
            }
        )
    # Show live/sandbox first, then by name.
    rank = {"live": 0, "sandbox": 1, "planned": 2}
    rows.sort(key=lambda r: (rank.get(r["status"], 9), r["display_name"]))
    return rows


def _bootstrap() -> None:
    """
    Seed the catalog. The reference connector (Facturama) is registered with a
    factory; the rest are catalog-only roadmap entries so the marketplace shows
    the full Mexican-tool landscape with honest build status.
    """
    from .base import AuthType, Freshness
    from .canonical import DataQuality
    from .connectors.facturama import FacturamaConnector, FACTURAMA_DESCRIPTOR
    from .connectors.belvo import BelvoConnector, BELVO_DESCRIPTOR

    # --- registered (code exists) ----------------------------------------- #
    register(FACTURAMA_DESCRIPTOR, FacturamaConnector)
    # Belvo: one vendor for the bank account (CLABE) + the exporter's CFDIs (SAT).
    # Live methods implemented; flips on when BELVO_SECRET_* + a link id are set.
    register(BELVO_DESCRIPTOR, BelvoConnector)

    # --- catalog-only roadmap (no code yet; honest about API status) ------ #
    register(ConnectorDescriptor(
        key="alegra",
        display_name="Alegra (cloud accounting + invoicing)",
        category="accounting",
        auth_type=AuthType.API_KEY,
        freshness=Freshness.NEAR_REALTIME,
        data_quality=DataQuality.ACCOUNTING_SYSTEM,
        can_pull_invoices=True, can_pull_status=True, can_push_offer=True, can_webhook=True,
        segment_coverage="LatAm SME cloud accounting; documented public REST API + webhooks.",
        status="planned", api_verified=True,
        docs_url="https://developer.alegra.com/",
        notes="Strong 2nd target: real public API + webhooks. Confirm MX CFDI 4.0 coverage in sandbox.",
    ))
    register(ConnectorDescriptor(
        key="contpaqi",
        display_name="CONTPAQi (desktop accounting, MX market leader)",
        category="accounting",
        auth_type=AuthType.API_KEY,
        freshness=Freshness.BATCH,
        data_quality=DataQuality.ACCOUNTING_SYSTEM,
        can_pull_invoices=True, can_pull_status=True,
        segment_coverage="Dominant in MX SME accounting, esp. via contadores. Mostly on-prem/SDK.",
        status="planned", api_verified=False,
        notes="UNVERIFIED public cloud API — likely SDK/connector-led or partner via contador. High reach, harder integration.",
    ))
    register(ConnectorDescriptor(
        key="aspel",
        display_name="Aspel SAE/COI (MX SME ERP/accounting)",
        category="accounting",
        auth_type=AuthType.API_KEY,
        freshness=Freshness.BATCH,
        data_quality=DataQuality.ACCOUNTING_SYSTEM,
        can_pull_invoices=True, can_pull_status=True,
        segment_coverage="Long-standing MX SME ERP (now Siigo-owned). On-prem heritage.",
        status="planned", api_verified=False,
        notes="UNVERIFIED public API — historically desktop/SDK. Reach via Siigo cloud roadmap.",
    ))
    register(ConnectorDescriptor(
        key="bind_erp",
        display_name="Bind ERP (cloud ERP for MX SMEs)",
        category="erp",
        auth_type=AuthType.API_KEY,
        freshness=Freshness.NEAR_REALTIME,
        data_quality=DataQuality.ACCOUNTING_SYSTEM,
        can_pull_invoices=True, can_pull_status=True, can_webhook=True,
        segment_coverage="Cloud ERP popular with MX SMEs incl. manufacturing/distribution.",
        status="planned", api_verified=True,
        docs_url="https://developers.bind.com.mx/",
        notes="Confirmed REST API + Python SDK. GET /api/Invoices/{id}/xml returns raw stamped CFDI. Per-customer API key (not delegated OAuth).",
    ))
    register(ConnectorDescriptor(
        key="quickbooks_mx",
        display_name="QuickBooks (Intuit) — MX usage",
        category="accounting",
        auth_type=AuthType.OAUTH2,
        freshness=Freshness.NEAR_REALTIME,
        data_quality=DataQuality.ACCOUNTING_SYSTEM,
        can_pull_invoices=True, can_pull_status=True, can_webhook=True,
        segment_coverage="Global SMB API (OAuth2 + webhooks); MX-localized CFDI product DISCONTINUED 2023.",
        status="planned", api_verified=False,
        notes="NOT VIABLE: QuickBooks Mexico (CFDI) was withdrawn 2023-04-30 — global QBO API has no CFDI fields. Kept for completeness only.",
    ))
    register(ConnectorDescriptor(
        key="solucion_factible",
        display_name="Solución Factible (PAC / timbrado)",
        category="pac",
        auth_type=AuthType.API_KEY,
        freshness=Freshness.REALTIME,
        data_quality=DataQuality.CFDI_AT_SOURCE,
        can_pull_invoices=True, can_pull_status=True, can_webhook=False,
        segment_coverage="Established PAC; CFDI 4.0 stamping + SAT validation web services.",
        status="planned", api_verified=True,
        docs_url="https://solucionfactible.com/sfic/capitulos/timbrado/ws-timbrado.jsp",
        notes="Confirmed SOAP WS with public test env + sample creds (timbrar/cancelar by UUID). REP endpoint unconfirmed. Same shape as Facturama connector.",
    ))
    register(ConnectorDescriptor(
        key="edicom",
        display_name="EDICOM (enterprise e-invoicing / EDI)",
        category="pac",
        auth_type=AuthType.MUTUAL_TLS,
        freshness=Freshness.REALTIME,
        data_quality=DataQuality.CFDI_AT_SOURCE,
        can_pull_invoices=True, can_pull_status=True,
        segment_coverage="Enterprise PAC/EDI for maquilas & Tier-1s — high invoice value, fewer accounts.",
        status="planned", api_verified=False,
        notes="Enterprise integration (EDI/AS2/web services). Heavier effort, larger tickets.",
    ))
    register(ConnectorDescriptor(
        key="sap_ariba",
        display_name="SAP Ariba / S4 (buyer-side AP & procurement)",
        category="buyer_ap",
        auth_type=AuthType.OAUTH2,
        freshness=Freshness.NEAR_REALTIME,
        data_quality=DataQuality.ACCOUNTING_SYSTEM,
        can_pull_invoices=True, can_pull_status=True,
        segment_coverage="Anchor US/Tier-1 BUYERS run this. Source of invoice CONFIRMATION (gold for underwriting).",
        status="planned", api_verified=True,
        notes="Buyer-side: confirmed receivables de-risk the asset. Long enterprise sales cycle.",
    ))


_bootstrap()
