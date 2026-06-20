"""
SAT CFDI status adapter.

``LiveSatAdapter`` is REAL: it wraps :mod:`apps.risk.sat_cfdi`, which POSTs to
SAT's public ``ConsultaCFDIService`` SOAP endpoint and parses the response. No
credentials are needed — this endpoint is public.

  ⚠️  NOTE: SAT stopped publishing the WSDL, but the SOAP service itself still
      runs at the documented endpoint. We therefore hand-build the SOAP envelope
      (see ``apps.risk.sat_cfdi``) instead of generating a client from the WSDL.

``StubSatAdapter`` returns a realistic canned ``SatStatus`` so the whole pipeline
and its tests run offline and deterministically. Defaults to a clean Vigente /
EFOS-clean invoice; pass overrides to simulate cancellations, EFOS hits, etc.
"""
from __future__ import annotations

from apps.risk import sat_cfdi

from .base import CfdiRef, SatAdapter, SatStatus

# EFOS "200" = issuer is NOT on the 69-B blacklist. Empty is treated as clean too.
_EFOS_CLEAN = {"200", ""}


def _efos_flagged(validacion_efos: str | None) -> bool:
    return (validacion_efos or "").strip() not in _EFOS_CLEAN


class LiveSatAdapter(SatAdapter):
    """Calls SAT's public CFDI service for real (graceful fallback on failure)."""

    def __init__(self, *, timeout: int = sat_cfdi.DEFAULT_TIMEOUT) -> None:
        self.timeout = timeout

    def consulta(self, ref: CfdiRef) -> SatStatus:
        result = sat_cfdi.consulta_cfdi(
            ref.issuer_rfc,
            ref.recipient_rfc,
            ref.total,
            ref.uuid,
            seal_last8=ref.seal_last8,
            timeout=self.timeout,
        )
        if not result.get("ok"):
            # Unreachable / unparseable → no estado. The verifier fails closed.
            return SatStatus(
                estado="",
                source="live",
                error=result.get("error", "SAT call failed"),
                raw=result,
            )
        return SatStatus(
            estado=result.get("estado") or "",
            es_cancelable=result.get("es_cancelable"),
            estatus_cancelacion=result.get("estatus_cancelacion"),
            efos_flagged=_efos_flagged(result.get("validacion_efos")),
            codigo_estatus=result.get("codigo_estatus"),
            source="live",
            raw=result,
        )


class StubSatAdapter(SatAdapter):
    """
    Deterministic mock. Defaults to a clean, live, EFOS-clean invoice.

    TODO(real): delete this in production paths; ``LiveSatAdapter`` already works.
    Kept for offline demos, tests, and CI where outbound SOAP is unavailable.
    """

    def __init__(
        self,
        *,
        estado: str = SatStatus.VIGENTE,
        estatus_cancelacion: str | None = None,
        es_cancelable: str | None = "Cancelable sin aceptación",
        efos_flagged: bool = False,
    ) -> None:
        self._status = SatStatus(
            estado=estado,
            es_cancelable=es_cancelable,
            estatus_cancelacion=estatus_cancelacion,
            efos_flagged=efos_flagged,
            codigo_estatus="S - Comprobante obtenido satisfactoriamente.",
            source="stub",
        )

    def consulta(self, ref: CfdiRef) -> SatStatus:  # noqa: ARG002 - canned response
        # Return a copy so callers can't mutate the canned template.
        s = self._status
        return SatStatus(
            estado=s.estado,
            es_cancelable=s.es_cancelable,
            estatus_cancelacion=s.estatus_cancelacion,
            efos_flagged=s.efos_flagged,
            codigo_estatus=s.codigo_estatus,
            source="stub",
        )
