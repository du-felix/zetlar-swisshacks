"""
Real client for SAT's **public** CFDI validation web service.

Mexico's tax authority (SAT) exposes a no-auth SOAP endpoint that, given an
invoice's fiscal fingerprint (issuer RFC + receiver RFC + total + UUID), returns
the document's official status:

  • Estado            → "Vigente" (valid) or "Cancelado" (cancelled)
  • EsCancelable / EstatusCancelacion → cancellation workflow state
  • ValidacionEFOS    → whether the issuer is on SAT's EFOS list (companies that
                        invoice simulated operations — i.e. invoice fraud)

This is genuinely public information, so we call it for real whenever an invoice
carries its CFDI identifiers. It is the strongest signal we can get for free: it
proves the receivable is a real, uncancelled, non-blacklisted invoice — which
directly drives the ``cfdi_valid`` hard gate.

What this endpoint does NOT expose: **payment status**. "Paid" lives in the
issuer's Complemento de Pago CFDIs, which require the taxpayer's authenticated
records (RFC + CIEC / e.firma) — see ``connectors.py`` / ``docs/10``.

Endpoint: https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc
"""
from __future__ import annotations

import re
import socket
import urllib.error
import urllib.request

ENDPOINT = "https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc"
SOAP_ACTION = "http://tempuri.org/IConsultaCFDIService/Consulta"
DEFAULT_TIMEOUT = 8  # seconds; never block the assessment on a slow SAT call


def build_expression(
    issuer_rfc: str,
    receiver_rfc: str,
    total: str,
    uuid: str,
    seal_last8: str = "",
) -> str:
    """
    The SAT 'expresión impresa' query string embedded in every CFDI's QR.

    ``seal_last8`` is ``fe`` — the last 8 characters of the CFDI's digital seal
    (sello). SAT expects it for CFDI 3.3+; passing it tightens the match.
    """
    expr = f"?re={issuer_rfc.strip()}&rr={receiver_rfc.strip()}&tt={total}&id={uuid.strip()}"
    if seal_last8 and seal_last8.strip():
        expr += f"&fe={seal_last8.strip()}"
    return expr


def _envelope(expression: str) -> bytes:
    # CDATA-wrap the expression so its '&' separators need no escaping.
    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" '
        'xmlns:tem="http://tempuri.org/">'
        "<s:Body><tem:Consulta><tem:expresionImpresa>"
        f"<![CDATA[{expression}]]>"
        "</tem:expresionImpresa></tem:Consulta></s:Body></s:Envelope>"
    ).encode("utf-8")


def _extract(tag: str, xml: str) -> str | None:
    """Namespace-tolerant scrape of <...:Tag>value</...:Tag>."""
    m = re.search(rf"<[\w:]*{tag}[^>]*>([^<]*)</[\w:]*{tag}>", xml)
    return m.group(1).strip() if m else None


def parse_consulta_response(xml: str) -> dict:
    """Pull the result fields out of a SOAP response (no network)."""
    return {
        "codigo_estatus": _extract("CodigoEstatus", xml),
        "estado": _extract("Estado", xml),
        "es_cancelable": _extract("EsCancelable", xml),
        "estatus_cancelacion": _extract("EstatusCancelacion", xml),
        "validacion_efos": _extract("ValidacionEFOS", xml),
    }


def consulta_cfdi(
    issuer_rfc: str,
    receiver_rfc: str,
    total: str,
    uuid: str,
    *,
    seal_last8: str = "",
    timeout: int = DEFAULT_TIMEOUT,
) -> dict:
    """
    Call SAT's public validation service. Returns the parsed result plus
    ``ok=True``, or ``{"ok": False, "error": ...}`` on any network/parse failure
    so callers can fall back gracefully.
    """
    expression = build_expression(issuer_rfc, receiver_rfc, total, uuid, seal_last8)
    request = urllib.request.Request(
        ENDPOINT,
        data=_envelope(expression),
        headers={
            "Content-Type": "text/xml; charset=utf-8",
            "SOAPAction": SOAP_ACTION,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            body = resp.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, socket.timeout, TimeoutError, OSError) as exc:
        return {"ok": False, "error": f"SAT request failed: {exc}"}

    parsed = parse_consulta_response(body)
    if not parsed.get("estado"):
        return {"ok": False, "error": "Unparseable SAT response", **parsed}
    parsed["ok"] = True
    return parsed
