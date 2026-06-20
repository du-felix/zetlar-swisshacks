"""
REFERENCE CONNECTOR — Facturama (PAC / e-invoicing), CFDI-at-source.

Why this one first: a PAC is the *source of truth* for a CFDI. Pulling from a PAC
means the UUID, sello and RFCs we ingest are the certified document itself, not a
user's typing — the highest data-quality tier (``CFDI_AT_SOURCE``). That is the
moat made concrete: one integration is both a distribution channel and a
pre-verified feed.

Status: STUBBED. The interface and field-mapping are real and exercised by the
demo/tests against built-in fixtures. The ``_live_*`` methods sketch the real
HTTP calls and are gated behind ``config.live`` — they raise ``NotImplementedError``
with a TODO until a sandbox credential is wired. We do NOT ship fake credentials
or pretend to hit a live API.

API shape note (confidence: MEDIUM — VERIFY in sandbox before going live):
Facturama publishes a REST API at ``https://api.facturama.mx`` documented at
https://apisandbox.facturama.mx/guias and https://facturama.mx/ . Auth is HTTP
Basic (account user/password) or a token. The exact JSON field names below are a
plausible PAC shape and are marked TODO where unconfirmed — the mapper reads
defensively (``.get``) so a field rename can't crash ingestion.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional, Sequence

from ..base import (
    AuthType,
    Connector,
    ConnectorDescriptor,
    Freshness,
    InvoiceStatusUpdate,
)
from ..canonical import (
    CanonicalInvoice,
    CfdiType,
    DataQuality,
    PartyRef,
)
from apps.verification.adapters import PaymentMethod


FACTURAMA_DESCRIPTOR = ConnectorDescriptor(
    key="facturama",
    display_name="Facturama (PAC / e-invoicing)",
    category="pac",
    auth_type=AuthType.API_KEY,          # HTTP Basic / token (per-account)
    freshness=Freshness.REALTIME,        # webhook on stamp + on-demand pull
    data_quality=DataQuality.CFDI_AT_SOURCE,
    can_pull_invoices=True,
    can_pull_status=True,
    can_push_offer=False,                # PAC has no exporter-facing UI surface
    can_webhook=True,
    segment_coverage=(
        "Developer-first PAC widely used by MX SaaS/SMEs for CFDI 4.0 stamping; "
        "documented public REST API + sandbox."
    ),
    status="sandbox",                    # connector exists; awaiting real sandbox creds
    api_verified=True,                   # a public API is documented (endpoints TBD-verified)
    docs_url="https://apisandbox.facturama.mx/guias",
    notes="Reference connector. CFDI-at-source = highest data quality. VERIFY exact JSON fields in sandbox.",
)


class FacturamaConnector(Connector):
    """Pulls stamped CFDIs from Facturama and maps them to the canonical model."""

    descriptor = FACTURAMA_DESCRIPTOR

    # ----------------------------------------------------------------------- #
    # auth                                                                     #
    # ----------------------------------------------------------------------- #
    def authenticate(self) -> bool:
        if not self.config.live:
            return True  # stub mode: nothing to authenticate against
        return self._live_authenticate()

    def _live_authenticate(self) -> bool:
        # TODO(live): construct an HTTP Basic session from
        #   self.config.credentials["username" / "password"] (or a token) and
        #   verify with a cheap call (e.g. GET /api/cfdi?type=issued&limit=1).
        # Keep all secret material in self.config.credentials — never hardcode.
        raise NotImplementedError(
            "Facturama live auth not wired — set config.live=False (stub) or implement _live_authenticate()."
        )

    # ----------------------------------------------------------------------- #
    # pullInvoices                                                             #
    # ----------------------------------------------------------------------- #
    def pull_invoices(
        self,
        *,
        since: Optional[datetime] = None,
        limit: int = 100,
    ) -> Sequence[CanonicalInvoice]:
        raw_items = (
            self._live_list_cfdi(since=since, limit=limit)
            if self.config.live
            else _STUB_CFDI_FEED[:limit]
        )
        pulled_at = datetime.now(timezone.utc)
        return [self._map_cfdi(item, pulled_at=pulled_at) for item in raw_items]

    def _live_list_cfdi(self, *, since: Optional[datetime], limit: int) -> list[dict]:
        # TODO(live): GET {base_url}/api/cfdi?type=issued&start={since}&limit={limit}
        #   paginate; return the raw JSON list. Map each via _map_cfdi.
        raise NotImplementedError("Facturama live pull not wired — see TODO.")

    # ----------------------------------------------------------------------- #
    # pullInvoiceStatus                                                        #
    # ----------------------------------------------------------------------- #
    def pull_invoice_status(self, external_id: str) -> InvoiceStatusUpdate:
        if not self.config.live:
            item = next((c for c in _STUB_CFDI_FEED if c["Id"] == external_id), None)
            return InvoiceStatusUpdate(
                external_id=external_id,
                uuid=(item or {}).get("Complement", {}).get("TaxStamp", {}).get("Uuid", ""),
                source_cfdi_status=_norm_status((item or {}).get("Status", "unknown")),
                has_payment_complement=bool((item or {}).get("_hasPaymentComplement", False)),
                checked_at=datetime.now(timezone.utc),
                raw=item or {},
            )
        return self._live_status(external_id)

    def _live_status(self, external_id: str) -> InvoiceStatusUpdate:
        # TODO(live): GET {base_url}/api/cfdi/{external_id} → read Status +
        #   any related payment complement (complemento de pago). Note: SAT is the
        #   authoritative source — apps.verification re-checks status via SAT.
        raise NotImplementedError("Facturama live status not wired — see TODO.")

    # ----------------------------------------------------------------------- #
    # webhookOnNewInvoice                                                      #
    # ----------------------------------------------------------------------- #
    def handle_webhook(self, payload: dict, headers: Optional[dict] = None) -> Sequence[CanonicalInvoice]:
        # TODO(live): verify the webhook signature (headers) BEFORE trusting payload.
        # Stub/live share the same mapper — a webhook delivers one stamped CFDI.
        if not payload:
            return []
        return [self._map_cfdi(payload, pulled_at=datetime.now(timezone.utc))]

    # ----------------------------------------------------------------------- #
    # mapping: vendor JSON → canonical (defensive; never trusts field presence)#
    # ----------------------------------------------------------------------- #
    def _map_cfdi(self, item: dict, *, pulled_at: datetime) -> CanonicalInvoice:
        issuer = item.get("Issuer", {}) or {}
        receiver = item.get("Receiver", {}) or {}
        stamp = (item.get("Complement", {}) or {}).get("TaxStamp", {}) or {}

        total = Decimal(str(item.get("Total", "0")))
        method_raw = (item.get("PaymentMethod") or item.get("MetodoPago") or "PPD").upper()
        method = PaymentMethod.PPD if method_raw == "PPD" else (
            PaymentMethod.PUE if method_raw == "PUE" else PaymentMethod.UNKNOWN
        )

        rec_country = (receiver.get("TaxResidence") or receiver.get("Country") or "MX").upper()
        # CFDI export marker: a "Comercio Exterior" complemento (or foreign receptor).
        has_export = bool(item.get("HasComercioExterior") or rec_country not in ("", "MX", "MEX"))

        return CanonicalInvoice(
            source_connector=self.descriptor.key,
            external_id=str(item.get("Id", "")),
            data_quality=DataQuality.CFDI_AT_SOURCE,
            pulled_at=pulled_at,
            uuid=stamp.get("Uuid", ""),
            issuer=PartyRef(
                rfc=issuer.get("Rfc", ""),
                name=issuer.get("Name", ""),
                country="MX",
            ),
            recipient=PartyRef(
                rfc=receiver.get("Rfc", ""),
                name=receiver.get("Name", ""),
                country="US" if rec_country in ("USA", "US", "EUA") else rec_country,
                foreign_tax_id=receiver.get("NumRegIdTrib", ""),
            ),
            total=total,
            currency=(item.get("Currency") or "MXN").upper(),
            subtotal=_maybe_decimal(item.get("Subtotal")),
            issue_date=_maybe_date(item.get("Date")),
            due_date=_maybe_date(item.get("DueDate")),
            payment_method=method,
            payment_form=str(item.get("PaymentForm") or item.get("FormaPago") or ""),
            cfdi_type=_map_cfdi_type(item.get("CfdiType") or item.get("TipoDeComprobante") or "I"),
            serie=str(item.get("Serie", "")),
            folio=str(item.get("Folio", "")),
            uso_cfdi=str(item.get("Receiver", {}).get("CfdiUse", "") or item.get("CfdiUse", "")),
            seal_last8=_last8(stamp.get("SatSign") or stamp.get("CfdiSign") or ""),
            source_cfdi_status=_norm_status(item.get("Status", "unknown")),
            has_payment_complement=bool(item.get("_hasPaymentComplement", False)),
            has_export_complement=has_export,
            xml_url=str(item.get("_links", {}).get("xml", "")),
            pdf_url=str(item.get("_links", {}).get("pdf", "")),
            raw=item,
        )


# --------------------------------------------------------------------------- #
# small mapping helpers                                                        #
# --------------------------------------------------------------------------- #
def _maybe_decimal(v) -> Optional[Decimal]:
    return None if v in (None, "") else Decimal(str(v))


def _maybe_date(v) -> Optional[date]:
    if not v:
        return None
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).date()
    except ValueError:
        return None


def _last8(s: str) -> str:
    return (s or "")[-8:]


def _norm_status(s: str) -> str:
    s = (s or "").strip().lower()
    if s in ("active", "vigente", "valid"):
        return "vigente"
    if s in ("canceled", "cancelled", "cancelado"):
        return "cancelado"
    return "unknown"


def _map_cfdi_type(s: str) -> CfdiType:
    s = (s or "I").strip().upper()
    try:
        return CfdiType(s[0])
    except ValueError:
        return CfdiType.UNKNOWN


# --------------------------------------------------------------------------- #
# STUB FIXTURES — realistic CFDI 4.0 shapes so the demo/tests run offline.     #
# These are fabricated samples (NOT real taxpayers); RFCs are SAT's documented #
# generic test RFCs. Field names mirror a Facturama-style payload (VERIFY).    #
# --------------------------------------------------------------------------- #
_STUB_CFDI_FEED: list[dict] = [
    {
        "Id": "fact_0001",
        "Status": "active",
        "CfdiType": "I",
        "Serie": "EXP",
        "Folio": "1042",
        "Date": "2026-06-01T10:00:00",
        "DueDate": "2026-08-30",
        "Currency": "USD",
        "PaymentMethod": "PPD",          # deferred → financeable
        "PaymentForm": "99",             # por definir
        "Subtotal": "118000.00",
        "Total": "118000.00",
        "HasComercioExterior": True,     # true export invoice
        "_hasPaymentComplement": False,
        "Issuer": {"Rfc": "EKU9003173C9", "Name": "Autopartes del Bajío SA de CV"},
        "Receiver": {
            "Rfc": "XEXX010101000",      # generic foreign-receptor RFC
            "Name": "Midwest Auto Components LLC",
            "TaxResidence": "USA",
            "NumRegIdTrib": "98-7654321",
            "CfdiUse": "S01",
        },
        "Complement": {"TaxStamp": {"Uuid": "5f3b9c2a-1e7d-4a9f-9b2c-7e1a4d6f8c10", "SatSign": "Zx91KpQ7"}},
        "_links": {"xml": "https://api.facturama.mx/cfdi/fact_0001/xml", "pdf": "https://api.facturama.mx/cfdi/fact_0001/pdf"},
    },
    {
        "Id": "fact_0002",
        "Status": "active",
        "CfdiType": "I",
        "Serie": "EXP",
        "Folio": "1043",
        "Date": "2026-06-05T09:30:00",
        "DueDate": "2026-09-03",
        "Currency": "USD",
        "PaymentMethod": "PPD",
        "PaymentForm": "99",
        "Subtotal": "64500.00",
        "Total": "64500.00",
        "HasComercioExterior": True,
        "_hasPaymentComplement": False,
        "Issuer": {"Rfc": "EKU9003173C9", "Name": "Autopartes del Bajío SA de CV"},
        "Receiver": {
            "Rfc": "XEXX010101000",
            "Name": "Lone Star Electronics Inc",
            "TaxResidence": "USA",
            "NumRegIdTrib": "47-1122334",
            "CfdiUse": "S01",
        },
        "Complement": {"TaxStamp": {"Uuid": "a1c4e8b2-9d3f-4c71-8a0e-2b6d9f1c3e55", "SatSign": "Lm22Tg8r"}},
        "_links": {"xml": "https://api.facturama.mx/cfdi/fact_0002/xml", "pdf": "https://api.facturama.mx/cfdi/fact_0002/pdf"},
    },
    {
        # A PUE invoice — paid in one exhibition → NOT a deferred receivable.
        # Included so the pre-screen + verification correctly reject it.
        "Id": "fact_0003",
        "Status": "active",
        "CfdiType": "I",
        "Serie": "NAC",
        "Folio": "2210",
        "Date": "2026-06-10T12:00:00",
        "Currency": "MXN",
        "PaymentMethod": "PUE",
        "PaymentForm": "03",
        "Total": "23000.00",
        "_hasPaymentComplement": False,
        "Issuer": {"Rfc": "EKU9003173C9", "Name": "Autopartes del Bajío SA de CV"},
        "Receiver": {"Rfc": "XAXX010101000", "Name": "Cliente Nacional", "TaxResidence": "MX", "CfdiUse": "G03"},
        "Complement": {"TaxStamp": {"Uuid": "c9f1a3d5-7b2e-4f88-9c01-5a7e3b1d2f44", "SatSign": "Qw88Nb1z"}},
        "_links": {},
    },
]
