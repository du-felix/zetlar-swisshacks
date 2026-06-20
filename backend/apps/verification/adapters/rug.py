"""
RUG adapter — Mexico's Registro Único de Garantías Mobiliarias.

RUG is the national registry of security interests over movable property,
including the assignment/pledge of receivables. Before advancing against an
invoice we search RUG for an existing ``garantía`` over the same receivable
(keyed by issuer RFC + invoice UUID) to avoid financing paper already pledged
to another lender.

  ⚠️  FULLY STUBBED. RUG (https://www.rug.gob.mx) offers public consultation but
      no documented, stable machine API for programmatic lien search; production
      integration is typically via a "boletín registral" / certified-search
      provider or RPA over the official portal.
      → Endpoint + auth are CONFIG, not hardcoded here. See README.

``StubRugAdapter`` defaults to "no lien found". Construct it with ``pledged=True``
(and a holder/folio) to simulate a double-pledge hit in tests/demos.
"""
from __future__ import annotations

from .base import RugAdapter, RugResult


class StubRugAdapter(RugAdapter):
    """Deterministic mock. Defaults to unpledged."""

    def __init__(
        self,
        *,
        pledged: bool = False,
        holder: str | None = None,
        garantia_folio: str | None = None,
        aviso_preventivo: str | None = None,
    ) -> None:
        self._result = RugResult(
            pledged=pledged,
            holder=holder,
            garantia_folio=garantia_folio,
            aviso_preventivo=aviso_preventivo,
            source="stub",
        )

    def check(self, *, issuer_rfc: str, invoice_uuid: str) -> RugResult:  # noqa: ARG002
        return self._result


class LiveRugAdapter(RugAdapter):
    """
    Placeholder for the real RUG integration.

    TODO(real): call the configured RUG search provider with ``issuer_rfc`` +
    ``invoice_uuid`` and map its response to :class:`RugResult`. Until wired, this
    deliberately RAISES so it can never silently pass an unverified invoice.
    """

    def __init__(self, *, endpoint: str | None = None, api_key: str | None = None) -> None:
        self.endpoint = endpoint  # CONFIG — never hardcode
        self.api_key = api_key

    def check(self, *, issuer_rfc: str, invoice_uuid: str) -> RugResult:  # noqa: ARG002
        raise NotImplementedError(
            "LiveRugAdapter is not wired yet — configure RUG_SEARCH_ENDPOINT / "
            "credentials and implement the search call. Use StubRugAdapter for now."
        )
