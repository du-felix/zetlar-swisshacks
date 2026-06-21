"""
Xaman (formerly XUMM) wallet sign-in — non-custodial ADDRESS PROOF only.

This is identity, not value transfer. We create a Xaman ``SignIn`` payload; the
exporter scans the QR (or taps the deeplink) in the Xaman app and approves;
Xaman tells us which XRPL account signed. That *proves the human controls the
address* — no seed ever touches our server and no money moves. The rest of the
demo stays custodial (see apps/xrpl_gateway/models.py); this only adds a
self-custody handshake for the one human actor who has a wallet: the exporter.

Gated behind real Xaman API credentials, exactly like the Belvo connector. Ships
in STUB mode so the demo runs fully offline: stub returns a synthetic payload
and, after a beat, resolves to a caller-supplied demo address. Flips live the
moment ``XAMAN_API_KEY`` / ``XAMAN_API_SECRET`` are set in the env.

API (https://xumm.readme.io/ — Platform API), VERIFY exact fields in sandbox:
  POST https://xumm.app/api/v1/platform/payload   {"txjson": {"TransactionType": "SignIn"}}
       → {uuid, next: {always: <deeplink>}, refs: {qr_png: <png url>}, pushed}
  GET  https://xumm.app/api/v1/platform/payload/<uuid>
       → {meta: {resolved, signed, cancelled, expired}, response: {account, txid}}
Auth headers: ``X-API-Key`` / ``X-API-Secret`` (the org's API credentials).
"""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
import uuid as uuidlib

from django.conf import settings

XAMAN_API_BASE = "https://xumm.app/api/v1/platform"

# How long the stub "scanning…" phase lasts before it auto-resolves, so the demo
# shows the waiting state briefly instead of snapping straight to connected.
_STUB_RESOLVE_AFTER_S = 1.8

# In-process store for stub sign-ins (uuid -> {created, account}). Single-process
# dev/demo only; the live path keeps its state inside Xaman, keyed by uuid.
_STUB: dict[str, dict] = {}


class XamanError(RuntimeError):
    """A non-2xx response from the Xaman API (status + truncated body)."""

    def __init__(self, status: int, body: str):
        super().__init__(f"Xaman API {status}: {body}")
        self.status = status
        self.body = body


def _creds() -> tuple[str, str]:
    return (
        getattr(settings, "XAMAN_API_KEY", "") or "",
        getattr(settings, "XAMAN_API_SECRET", "") or "",
    )


def is_live() -> bool:
    """True once both Xaman API credentials are configured."""
    key, secret = _creds()
    return bool(key and secret)


def _request(method: str, path: str, body: dict | None = None) -> dict:
    key, secret = _creds()
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        XAMAN_API_BASE + path,
        data=data,
        method=method,
        headers={
            "X-API-Key": key,
            "X-API-Secret": secret,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read().decode() or "null")
    except urllib.error.HTTPError as exc:  # 4xx/5xx
        raise XamanError(exc.code, exc.read().decode()[:500]) from exc


# --------------------------------------------------------------------------- #
# create — start a sign-in (returns a QR + deeplink to show the exporter)      #
# --------------------------------------------------------------------------- #
def create_signin_request(stub_account: str | None = None) -> dict:
    """
    Open a Xaman ``SignIn`` request. Returns the bits the frontend needs to
    render the handshake: ``{uuid, qr_png, deeplink, live}``. Poll
    :func:`get_signin_status` with the uuid to learn which address signed.
    """
    if not is_live():
        if settings.DEBUG is False:
            raise XamanError(
                503,
                "Xaman is not configured (XAMAN_API_KEY/XAMAN_API_SECRET) and stub "
                "sign-in is disabled in production. Set real Xaman credentials.",
            )
        token = "stub-" + uuidlib.uuid4().hex[:12]
        _STUB[token] = {"created": time.monotonic(), "account": stub_account or ""}
        return {
            "uuid": token,
            "qr_png": None,  # frontend renders a placeholder in stub mode
            "deeplink": f"https://xumm.app/sign/{token}",
            "live": False,
        }

    res = _request("POST", "/payload", {"txjson": {"TransactionType": "SignIn"}})
    return {
        "uuid": res.get("uuid"),
        "qr_png": (res.get("refs") or {}).get("qr_png"),
        "deeplink": (res.get("next") or {}).get("always"),
        "live": True,
    }


# --------------------------------------------------------------------------- #
# status — poll until the exporter approves (or it expires)                    #
# --------------------------------------------------------------------------- #
def get_signin_status(payload_uuid: str) -> dict:
    """
    Resolve a sign-in. Returns ``{resolved, signed, account, live}`` where
    ``account`` is the proven XRPL address once ``signed`` is true.
    """
    if payload_uuid in _STUB:
        rec = _STUB[payload_uuid]
        resolved = (time.monotonic() - rec["created"]) >= _STUB_RESOLVE_AFTER_S
        return {
            "resolved": resolved,
            "signed": resolved,
            "account": rec["account"] if resolved else None,
            "live": False,
        }

    res = _request("GET", f"/payload/{payload_uuid}")
    meta = res.get("meta") or {}
    response = res.get("response") or {}
    return {
        "resolved": bool(meta.get("resolved")),
        "signed": bool(meta.get("signed")),
        "cancelled": bool(meta.get("cancelled")),
        "expired": bool(meta.get("expired")),
        "account": response.get("account"),
        "live": True,
    }
