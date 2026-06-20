"""
The canonical INVOICE schema every connector maps into.

One internal model. Each external tool (CONTPAQi, Aspel, Alegra, Facturama,
SAP…) speaks its own dialect; a connector's only job is to translate that
dialect into a :class:`CanonicalInvoice`. Everything downstream — verification,
risk scoring, the XRPL advance — depends on this schema and never on a vendor's
payload shape.

Design rules:
  • Money is ``Decimal`` (never float). Currency is an ISO-4217 code string.
  • CFDI fields use SAT's own vocabulary (RFC, UUID, MetodoPago, complemento)
    so the mapping into ``apps.verification`` / ``apps.risk`` is lossless.
  • We REUSE ``PaymentMethod`` and produce a ``CfdiRef`` rather than minting
    parallel CFDI types — those already exist in ``apps.verification.adapters``.
  • Every instance is *provenance-tagged*: which connector produced it, when,
    and with what data quality. The risk engine treats CFDI-at-source data as
    higher quality than user-keyed data — provenance is underwriting signal.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Optional

# Reuse the canonical CFDI value objects — do NOT redefine them here.
from apps.verification.adapters import CfdiRef, PaymentMethod


class DataQuality(str, Enum):
    """
    How much we trust the invoice data, by provenance. Drives both auto-eligibility
    and the verification depth we apply.
    """

    # Pulled from a PAC / e-invoicing source: the stamped CFDI itself. Highest trust:
    # the UUID, sello and RFCs are the certified document, not a user's typing.
    CFDI_AT_SOURCE = "cfdi_at_source"
    # Pulled from an accounting/ERP system that *holds* the CFDI it generated.
    # Strong, but the record can drift from the stamped doc (edits, drafts).
    ACCOUNTING_SYSTEM = "accounting_system"
    # User keyed it into our portal (or a partner widget) by hand. Lowest trust —
    # must be SAT-validated before it can be auto-eligible.
    USER_DECLARED = "user_declared"


class CfdiType(str, Enum):
    """CFDI ``TipoDeComprobante``. We finance receivables → ``INGRESO``."""

    INGRESO = "I"   # income / a sale invoice → the receivable we finance
    EGRESO = "E"    # credit note
    PAGO = "P"      # payment complement (complemento de pago)
    NOMINA = "N"    # payroll
    TRASLADO = "T"  # transfer
    UNKNOWN = "?"


@dataclass(frozen=True)
class PartyRef:
    """A counterparty as the source tool knows it."""

    rfc: str                         # Mexican tax id (issuer = exporter, recipient = buyer)
    name: str = ""
    # For export invoices the buyer is foreign and carries the generic foreign RFC
    # XEXX010101000 plus a tax-residency country + foreign tax id in the CFDI.
    country: str = "MX"              # ISO-3166 alpha-2; "US" for the exporter's US buyer
    foreign_tax_id: str = ""         # NumRegIdTrib (buyer's foreign tax id), if export


@dataclass(frozen=True)
class CanonicalInvoice:
    """
    The provider-agnostic invoice. A connector returns these; the pipeline
    consumes them. Frozen so a pulled invoice is an immutable fact.
    """

    # --- provenance (who/when/how-trusted) ---------------------------------- #
    source_connector: str            # connector key, e.g. "facturama"
    external_id: str                 # the invoice's id in the source system
    data_quality: DataQuality
    pulled_at: datetime              # when we fetched it (freshness)

    # --- fiscal identity (the SAT primary key) ------------------------------ #
    uuid: str                        # folio fiscal — CFDI's globally unique id
    issuer: PartyRef                 # emisor — the exporter selling the receivable
    recipient: PartyRef              # receptor — the buyer who owes

    # --- money -------------------------------------------------------------- #
    total: Decimal
    currency: str = "MXN"            # ISO-4217 ("MXN" | "USD")
    subtotal: Optional[Decimal] = None

    # --- terms (drives the "deferred receivable" thesis) -------------------- #
    issue_date: Optional[date] = None
    due_date: Optional[date] = None
    payment_terms_days: Optional[int] = None   # net terms; derived if due_date present
    payment_method: PaymentMethod = PaymentMethod.PPD   # PPD = financeable deferred
    payment_form: str = ""           # c_FormaPago (03=transfer, 99=por definir…)

    # --- CFDI metadata ------------------------------------------------------ #
    cfdi_type: CfdiType = CfdiType.INGRESO
    serie: str = ""
    folio: str = ""
    uso_cfdi: str = ""               # CFDI use (G01, G03…)
    seal_last8: str = ""             # last 8 of the sello — needed to query SAT
    # Source's own view of status — NOT authoritative. SAT (via apps.verification)
    # is the source of truth; this is just what the tool last saw.
    source_cfdi_status: str = "unknown"   # "vigente" | "cancelado" | "unknown"
    has_payment_complement: bool = False  # source saw a complemento de pago settle it
    # complemento de comercio exterior present → it's a true export invoice.
    has_export_complement: bool = False

    # --- payloads / links --------------------------------------------------- #
    xml_url: str = ""                # link to the stamped CFDI XML in the source
    pdf_url: str = ""
    raw: dict = field(default_factory=dict)   # the original payload, for audit/debug

    # ----------------------------------------------------------------------- #
    # Derived views the rest of the platform consumes                          #
    # ----------------------------------------------------------------------- #
    def to_cfdi_ref(self) -> CfdiRef:
        """The fiscal fingerprint ``apps.verification`` needs to query SAT."""
        return CfdiRef(
            issuer_rfc=self.issuer.rfc,
            recipient_rfc=self.recipient.rfc,
            total=str(self.total),
            uuid=self.uuid,
            seal_last8=self.seal_last8,
        )

    @property
    def is_export_invoice(self) -> bool:
        """A receivable from a US (non-MX) buyer — zetlar's target asset."""
        return self.has_export_complement or self.recipient.country not in ("", "MX")

    @property
    def looks_financeable(self) -> bool:
        """
        Cheap pre-screen BEFORE we spend a SAT/RUG round-trip. Not a credit
        decision — just "is this the kind of doc we finance at all?":
        a deferred (PPD) income CFDI, not already settled, with a positive total.
        Authoritative liveness/open-ness still comes from apps.verification.
        """
        return (
            self.cfdi_type == CfdiType.INGRESO
            and self.payment_method == PaymentMethod.PPD
            and not self.has_payment_complement
            and self.total > 0
            and self.source_cfdi_status != "cancelado"
        )

    def with_provenance(self, *, connector: str, quality: DataQuality, at: datetime) -> "CanonicalInvoice":
        """Return a copy stamped with provenance (connectors use this on map)."""
        return dataclass_replace(self, source_connector=connector, data_quality=quality, pulled_at=at)


# Local import kept at the bottom to avoid shadowing the dataclass decorator name.
from dataclasses import replace as dataclass_replace  # noqa: E402
