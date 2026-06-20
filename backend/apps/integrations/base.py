"""
The normalized CONNECTOR interface — one adapter per external tool.

Adding a new integration = implement this interface, *not* rebuild the core.
Each connector is two things at once (the moat): a **distribution channel**
(`push_financing_offer` puts a "get paid today" button where the exporter
already works) and a **pre-verified data feed** (`pull_invoices` /
`handle_webhook` deliver CFDI straight from the source).

The five capabilities map 1:1 to the brief's interface:

    brief name             this interface
    ──────────────────     ─────────────────────────
    auth                 → authenticate()
    pullInvoices         → pull_invoices()
    pullInvoiceStatus    → pull_invoice_status()
    pushFinancingOffer   → push_financing_offer()
    webhookOnNewInvoice  → handle_webhook()

Connectors return :class:`CanonicalInvoice` objects and NOTHING vendor-shaped
crosses this boundary. Everything network-facing is behind a ``live`` flag so a
connector ships STUBBED (dev/CI never touch a partner API) and flips to live
once a sandbox credential is wired — the same convention ``apps.verification``
uses for SAT.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Optional, Sequence

from .canonical import CanonicalInvoice, DataQuality


class AuthType(str, Enum):
    """How a partner tool authenticates us / the exporter."""

    OAUTH2 = "oauth2"            # exporter grants consent; we hold a refresh token
    API_KEY = "api_key"         # per-tenant key (common for PACs)
    BASIC = "basic"             # username/password (legacy)
    MUTUAL_TLS = "mutual_tls"   # cert-pinned (enterprise ERP)
    NONE = "none"               # public/no-auth (rare)


class Freshness(str, Enum):
    """How current the data a connector returns is — a registry/UX signal."""

    REALTIME = "realtime"       # webhook on stamp/new invoice → seconds
    NEAR_REALTIME = "near_rt"   # short-poll (minutes)
    BATCH = "batch"             # daily/manual pull


@dataclass(frozen=True)
class ConnectorConfig:
    """Per-tenant connector configuration (never hardcode secrets — env/DB)."""

    tenant_id: str                       # the exporter/partner account in our system
    credentials: dict = field(default_factory=dict)  # token/key material (from secret store)
    base_url: str = ""                   # sandbox vs prod endpoint
    live: bool = False                   # False → stub; True → hit the real API
    extra: dict = field(default_factory=dict)


@dataclass(frozen=True)
class ConnectorDescriptor:
    """
    Static metadata the registry shows: what this integration is, how it
    authenticates, how fresh its data is, and what it can do. Powers the
    partner registry table and the embedded-UX capability checks.
    """

    key: str                             # stable id, e.g. "facturama"
    display_name: str                    # "Facturama (PAC / e-invoicing)"
    category: str                        # "pac" | "accounting" | "erp" | "buyer_ap"
    auth_type: AuthType
    freshness: Freshness
    data_quality: DataQuality            # the trust tier of invoices it yields
    # Capability flags — what the registry/UX may call on this connector.
    can_pull_invoices: bool = True
    can_pull_status: bool = True
    can_push_offer: bool = False         # can we render an inline offer in the tool?
    can_webhook: bool = False            # does the tool push new-invoice events?
    # Coverage notes for prioritization (kept human-readable on purpose).
    segment_coverage: str = ""           # who uses this tool in our segment
    status: str = "planned"             # "live" | "sandbox" | "planned"
    api_verified: bool = False           # True ONLY if we confirmed a public API exists
    docs_url: str = ""
    notes: str = ""


@dataclass(frozen=True)
class InvoiceStatusUpdate:
    """Lightweight status poll result (cheaper than a full re-pull)."""

    external_id: str
    uuid: str = ""
    source_cfdi_status: str = "unknown"   # "vigente" | "cancelado" | "unknown"
    has_payment_complement: bool = False  # settled via complemento de pago?
    checked_at: Optional[datetime] = None
    raw: dict = field(default_factory=dict)


@dataclass(frozen=True)
class FinancingOffer:
    """
    The "get paid today" offer we push back INTO the partner tool (the inline
    button / widget payload). Produced by our pricing once underwriting clears.
    """

    invoice_uuid: str
    advance_amount: str                  # what the exporter receives today
    advance_currency: str                # "USD" | "MXN"
    advance_rate: str                    # e.g. "0.95"
    fee_amount: str = ""
    expires_at: Optional[datetime] = None
    deep_link: str = ""                  # opens our consent/confirm flow
    decision: str = "APPROVE"            # APPROVE | REVIEW (REVIEW → "we'll get back")


@dataclass(frozen=True)
class OfferResult:
    """Outcome of surfacing an offer inside the partner tool."""

    delivered: bool
    placement: str = ""                  # "inline_button" | "api" | "email_fallback"
    raw: dict = field(default_factory=dict)


class Connector(ABC):
    """
    One external tool, behind a stable interface. Implement these five methods
    and the connector drops into the registry, the demo, and the embedded-UX
    layer with zero core changes.
    """

    #: Static metadata — every concrete connector sets this.
    descriptor: ConnectorDescriptor

    def __init__(self, config: ConnectorConfig):
        self.config = config

    # -- auth ---------------------------------------------------------------- #
    @abstractmethod
    def authenticate(self) -> bool:
        """
        Establish/refresh access for this tenant. Returns True when we hold a
        usable session/token. MUST NOT hit the network when ``config.live`` is
        False (stub returns True).
        """

    # -- pullInvoices -------------------------------------------------------- #
    @abstractmethod
    def pull_invoices(
        self,
        *,
        since: Optional[datetime] = None,
        limit: int = 100,
    ) -> Sequence[CanonicalInvoice]:
        """Fetch invoices stamped/updated since ``since``, mapped to canonical."""

    # -- pullInvoiceStatus --------------------------------------------------- #
    @abstractmethod
    def pull_invoice_status(self, external_id: str) -> InvoiceStatusUpdate:
        """Cheap freshness check for one invoice (cancelled? paid via complemento?)."""

    # -- pushFinancingOffer -------------------------------------------------- #
    def push_financing_offer(self, offer: FinancingOffer) -> OfferResult:
        """
        Surface the "get paid today" offer inside the partner tool. Default is a
        no-op (many data-only connectors can't render UI); connectors that *can*
        (those with ``can_push_offer``) override this.
        """
        return OfferResult(delivered=False, placement="unsupported")

    # -- webhookOnNewInvoice ------------------------------------------------- #
    def handle_webhook(self, payload: dict, headers: Optional[dict] = None) -> Sequence[CanonicalInvoice]:
        """
        Translate an inbound webhook (new/stamped invoice) into canonical
        invoices. Connectors that support push override this; default = none.
        Implementations MUST verify the webhook signature before trusting it.
        """
        return []
