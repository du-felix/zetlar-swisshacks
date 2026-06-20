"""
Adapter interfaces + the data contracts that flow between them.

The verifier (``apps.verification.verifier``) depends ONLY on these abstract
interfaces, never on a concrete SOAP/registry client. That is the seam that lets
us ship today with clearly-marked stubs and swap in real endpoints later without
touching the decision logic or its tests.

Three external worlds, three adapters:
  • SatAdapter      — SAT's public CFDI status service (is the invoice real & live?)
  • RugAdapter      — Mexico's RUG movable-collateral registry (is it pledged?)
  • PaymentAdapter  — Complemento de Pago / PPD-vs-PUE (is it still open or settled?)
And one internal world:
  • RegistryAdapter — our own ledger of financed invoices (the fast double-finance gate)
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import Enum
from typing import Optional


# --------------------------------------------------------------------------- #
# Value objects                                                               #
# --------------------------------------------------------------------------- #
class PaymentMethod(str, Enum):
    """CFDI ``MetodoPago``."""

    PPD = "PPD"  # Pago en parcialidades o diferido → a DEFERRED receivable → financeable
    PUE = "PUE"  # Pago en una sola exhibición → paid in one go → not a deferred receivable
    UNKNOWN = "UNKNOWN"


@dataclass(frozen=True)
class CfdiRef:
    """
    The fiscal fingerprint required to query SAT — exactly the fields encoded in
    every CFDI's QR ('expresión impresa'): ``re/rr/tt/id/fe``.
    """

    issuer_rfc: str          # re — emisor (the Mexican exporter selling the receivable)
    recipient_rfc: str       # rr — receptor (the buyer's MX tax id)
    total: str               # tt — invoice total, as a string to preserve formatting
    uuid: str                # id — folio fiscal (the CFDI's globally-unique id)
    seal_last8: str = ""     # fe — last 8 chars of the digital seal (sello)


@dataclass
class SatStatus:
    """Parsed result of a SAT ``ConsultaCFDIService`` call."""

    estado: str                                   # "Vigente" | "Cancelado" | "No Encontrado"
    es_cancelable: Optional[str] = None           # e.g. "Cancelable sin aceptación"
    estatus_cancelacion: Optional[str] = None     # e.g. "En proceso", "Cancelado con aceptación"
    efos_flagged: bool = False                    # issuer on SAT's EFOS (art. 69-B) blacklist
    codigo_estatus: Optional[str] = None
    source: str = "stub"                          # "live" | "stub"
    error: Optional[str] = None                   # set when the service was unreachable/unparseable
    raw: dict = field(default_factory=dict)

    # Canonical estado strings SAT returns.
    VIGENTE = "Vigente"
    CANCELADO = "Cancelado"
    NO_ENCONTRADO = "No Encontrado"

    @property
    def is_vigente(self) -> bool:
        return (self.estado or "").strip().lower() == "vigente"

    @property
    def is_cancelado(self) -> bool:
        return (self.estado or "").strip().lower() == "cancelado"

    @property
    def not_found(self) -> bool:
        return (self.estado or "").strip().lower() in ("no encontrado", "no localizado")

    @property
    def cancellation_in_process(self) -> bool:
        """
        SAT keeps Estado=Vigente while a cancellation request is pending. That is
        a live receivable about to disappear — we must treat it as a reject.
        """
        return "en proceso" in (self.estatus_cancelacion or "").strip().lower()


@dataclass
class RugResult:
    """Result of a RUG (Registro Único de Garantías Mobiliarias) lien search."""

    pledged: bool                              # True → an existing security interest exists
    holder: Optional[str] = None               # secured party (the lender already holding it)
    garantia_folio: Optional[str] = None       # RUG inscription folio
    aviso_preventivo: Optional[str] = None      # pre-filing notice reference, if any
    source: str = "stub"
    error: Optional[str] = None


@dataclass
class PaymentState:
    """PPD/PUE classification + Complemento de Pago settlement signal."""

    method: PaymentMethod = PaymentMethod.PPD
    complemento_found: bool = False            # a Complemento de Pago references this UUID
    paid_amount: Optional[Decimal] = None
    pay_date: Optional[date] = None
    outstanding_balance: Optional[Decimal] = None  # DoctoRelacionado ImpSaldoInsoluto
    source: str = "stub"

    @property
    def is_open_receivable(self) -> bool:
        """
        Financeable iff it is a deferred (PPD) receivable with no settlement
        complemento yet. PUE = paid in one exhibition (no open deferred balance);
        a PPD with a complemento = (partially/fully) settled.
        """
        return self.method == PaymentMethod.PPD and not self.complemento_found


@dataclass
class RegistryRecord:
    """A row in our internal financed-invoice ledger (provider-agnostic view)."""

    invoice_uuid: str
    issuer_rfc: str
    recipient_rfc: str
    amount: Decimal
    status: str                  # pending | financed | repaid | cancelled
    lender: str
    rug_aviso_ref: Optional[str] = None


# --------------------------------------------------------------------------- #
# Adapter interfaces                                                          #
# --------------------------------------------------------------------------- #
class SatAdapter(ABC):
    """Queries SAT's public CFDI validation service."""

    @abstractmethod
    def consulta(self, ref: CfdiRef) -> SatStatus:
        ...


class RugAdapter(ABC):
    """Searches Mexico's RUG for a prior security interest over a receivable."""

    @abstractmethod
    def check(self, *, issuer_rfc: str, invoice_uuid: str) -> RugResult:
        ...


class PaymentAdapter(ABC):
    """Resolves PPD/PUE and detects Complemento de Pago settlement."""

    @abstractmethod
    def payment_state(self, ref: CfdiRef, *, declared_method: PaymentMethod) -> PaymentState:
        ...


class RegistryAdapter(ABC):
    """Our internal ledger of financed/registered invoices — the fast-path gate."""

    @abstractmethod
    def find_active(self, invoice_uuid: str) -> Optional[RegistryRecord]:
        """Return an ACTIVE (pending|financed) record for this UUID, if one exists."""

    @abstractmethod
    def register(self, record: RegistryRecord) -> RegistryRecord:
        """
        Persist a new financing. MUST raise :class:`DoubleFinanceError` if an
        active record for the same UUID already exists (the structural guard).
        """

    @abstractmethod
    def set_status(self, invoice_uuid: str, status: str) -> None:
        """Transition the latest record for a UUID (financed→repaid|cancelled…)."""


class DoubleFinanceError(Exception):
    """Raised when a second active financing is attempted for one invoice UUID."""
