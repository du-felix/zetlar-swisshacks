"""
CONNECTOR — Belvo (Open Finance + SAT/CFDI aggregator for Mexico/LatAm).

Belvo is the regional data aggregator ("Plaid for LatAm"). It gives Float the two
connections an exporter needs through ONE vendor:

  • Fiscal (SAT)   → the exporter authorizes SAT with their RFC + CIEC; we pull
                     their real CFDIs (the invoices) — `pull_invoices()`.
  • Banking        → the exporter links their bank; we read accounts + the CLABE
                     where advances are paid — `list_bank_accounts()`.

Unlike the PAC connectors (Facturama), Belvo is delegated-consent: the exporter
creates a *link* (one-time consent), and we pull against that link id. The org
credentials (secret_id / secret_password) authenticate US to Belvo via HTTP
Basic; the per-exporter link id selects whose data we read.

Status: LIVE methods implemented (stdlib HTTP, no new dependency), gated behind
``config.live``. Ships STUBBED so dev/CI never touch the partner API; flips to
live the moment ``BELVO_SECRET_ID`` / ``BELVO_SECRET_PASSWORD`` are in the env
and a tenant link id is configured.

API shape note (confidence: MEDIUM — VERIFY in sandbox before going live):
Base URLs ``https://sandbox.belvo.com`` / ``https://api.belvo.com``; HTTP Basic
auth; ``POST /api/invoices/`` retrieves CFDIs for a fiscal link, ``GET
/api/accounts/`` lists bank accounts. JSON field names below mirror Belvo's
documented shape and are read defensively (``.get``) so a rename can't crash
ingestion — every uncertain field is marked TODO/VERIFY.
"""
from __future__ import annotations

import base64
import json
import urllib.error
import urllib.parse
import urllib.request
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


BELVO_DESCRIPTOR = ConnectorDescriptor(
    key="belvo",
    display_name="Belvo (Open Finance + SAT/CFDI)",
    category="aggregator",
    auth_type=AuthType.API_KEY,           # org secret_id/password (HTTP Basic); exporter consents via a link
    freshness=Freshness.NEAR_REALTIME,    # on-demand pull + webhooks
    data_quality=DataQuality.CFDI_AT_SOURCE,  # CFDIs come from SAT, the authority
    can_pull_invoices=True,
    can_pull_status=True,
    can_push_offer=False,
    can_webhook=True,
    segment_coverage=(
        "Regional aggregator (MX/LatAm). One vendor for BOTH the bank account "
        "(CLABE, via Open Finance) and the exporter's CFDIs (via SAT/Fiscal)."
    ),
    status="sandbox",                     # code exists; awaiting real sandbox creds
    api_verified=True,                    # public REST API + sandbox; fields VERIFY in sandbox
    docs_url="https://developers.belvo.com/",
    notes=(
        "Live methods implemented (stdlib HTTP). Set BELVO_SECRET_ID / "
        "BELVO_SECRET_PASSWORD + a tenant link id, then pull with ?live=1. "
        "VERIFY exact JSON fields in sandbox."
    ),
)


class BelvoError(RuntimeError):
    """A non-2xx response from the Belvo API (status + truncated body)."""

    def __init__(self, status: int, body: str):
        super().__init__(f"Belvo API {status}: {body}")
        self.status = status
        self.body = body


class BelvoClient:
    """Minimal Belvo REST client over stdlib urllib (HTTP Basic auth)."""

    ENVS = {
        "sandbox": "https://sandbox.belvo.com",
        "development": "https://development.belvo.com",
        "production": "https://api.belvo.com",
    }

    def __init__(self, secret_id: str, secret_password: str, env: str = "sandbox", timeout: int = 30):
        self.base = self.ENVS.get((env or "sandbox").lower(), self.ENVS["sandbox"])
        self.timeout = timeout
        self.secret_id = secret_id
        self.secret_password = secret_password
        token = base64.b64encode(f"{secret_id}:{secret_password}".encode()).decode()
        self._auth = f"Basic {token}"

    def create_widget_token(self, scopes: str = "read_institutions,write_links,read_links") -> dict:
        """Short-lived access token for the Belvo Connect Widget (front-end consent)."""
        return self.post("/api/token/", {
            "id": self.secret_id,
            "password": self.secret_password,
            "scopes": scopes,
        })

    def _request(self, method: str, path: str, *, params: Optional[dict] = None, body: Optional[dict] = None):
        url = self.base + path
        if params:
            clean = {k: v for k, v in params.items() if v is not None}
            if clean:
                url += "?" + urllib.parse.urlencode(clean)
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Authorization": self._auth,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode() or "null"
                return json.loads(raw)
        except urllib.error.HTTPError as exc:  # 4xx/5xx
            raise BelvoError(exc.code, exc.read().decode()[:500]) from exc

    def get(self, path: str, **params):
        return self._request("GET", path, params=params)

    def post(self, path: str, body: dict):
        return self._request("POST", path, body=body)

    def paginate(self, path: str, *, max_pages: int = 20, **params) -> list[dict]:
        """Follow Belvo's page-based pagination, return the flattened results."""
        out: list[dict] = []
        page = 1
        while page <= max_pages:
            res = self._request("GET", path, params={**params, "page": page})
            if isinstance(res, list):  # some endpoints return a bare list
                out.extend(res)
                break
            out.extend(res.get("results", []) or [])
            if not res.get("next"):
                break
            page += 1
        return out


class BelvoConnector(Connector):
    """Pulls CFDIs (fiscal/SAT) and bank accounts (CLABE) for a consented link."""

    descriptor = BELVO_DESCRIPTOR

    # ----------------------------------------------------------------------- #
    # client / config helpers                                                  #
    # ----------------------------------------------------------------------- #
    def _client(self) -> BelvoClient:
        c = self.config.credentials or {}
        secret_id = c.get("secret_id")
        secret_password = c.get("secret_password")
        if not (secret_id and secret_password):
            raise BelvoError(0, "missing BELVO_SECRET_ID / BELVO_SECRET_PASSWORD")
        return BelvoClient(secret_id, secret_password, env=c.get("env", "sandbox"))

    def _link_id(self) -> Optional[str]:
        c = self.config.credentials or {}
        return c.get("link_id") or (self.config.extra or {}).get("link_id")

    # ----------------------------------------------------------------------- #
    # auth                                                                     #
    # ----------------------------------------------------------------------- #
    def authenticate(self) -> bool:
        if not self.config.live:
            return True  # stub mode
        return self._live_authenticate()

    def _live_authenticate(self) -> bool:
        # Cheap reachability + credential check: list one institution.
        try:
            self._client().get("/api/institutions/", page_size=1)
            return True
        except BelvoError:
            return False

    # ----------------------------------------------------------------------- #
    # pullInvoices — CFDIs via the Fiscal (SAT) product                        #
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
        return [self._map_invoice(item, pulled_at=pulled_at) for item in raw_items]

    def _live_list_cfdi(self, *, since: Optional[datetime], limit: int) -> list[dict]:
        # Belvo retrieves CFDIs by POSTing the link + date window to /api/invoices/.
        # type=OUTFLOW = invoices the exporter ISSUED (their receivables). VERIFY.
        client = self._client()
        link = self._link_id()
        if not link:
            raise BelvoError(0, "no Belvo link_id configured for this tenant")
        date_from = (since.date().isoformat() if since else "2020-01-01")
        date_to = date.today().isoformat()
        body = {
            "link": link,
            "date_from": date_from,
            "date_to": date_to,
            "type": "OUTFLOW",          # TODO(verify): OUTFLOW vs "issued"
            "attach_xml": False,
            "save_data": True,
        }
        res = client.post("/api/invoices/", body)
        items = res if isinstance(res, list) else (res.get("results", []) if isinstance(res, dict) else [])
        return items[:limit]

    # ----------------------------------------------------------------------- #
    # pullInvoiceStatus                                                        #
    # ----------------------------------------------------------------------- #
    def pull_invoice_status(self, external_id: str) -> InvoiceStatusUpdate:
        if not self.config.live:
            item = next((c for c in _STUB_CFDI_FEED if c["id"] == external_id), None)
            return InvoiceStatusUpdate(
                external_id=external_id,
                uuid=(item or {}).get("invoice_identification", ""),
                source_cfdi_status=_norm_status((item or {}).get("status", "unknown")),
                has_payment_complement=bool((item or {}).get("_has_payment_complement", False)),
                checked_at=datetime.now(timezone.utc),
                raw=item or {},
            )
        item = self._client().get(f"/api/invoices/{external_id}/")
        return InvoiceStatusUpdate(
            external_id=external_id,
            uuid=(item or {}).get("invoice_identification", ""),
            source_cfdi_status=_norm_status((item or {}).get("status", "unknown")),
            has_payment_complement=bool((item or {}).get("_has_payment_complement", False)),
            checked_at=datetime.now(timezone.utc),
            raw=item or {},
        )

    # ----------------------------------------------------------------------- #
    # webhookOnNewInvoice                                                      #
    # ----------------------------------------------------------------------- #
    def handle_webhook(self, payload: dict, headers: Optional[dict] = None) -> Sequence[CanonicalInvoice]:
        # TODO(live): verify Belvo's webhook signature from headers BEFORE trusting payload.
        # A Belvo "invoices" webhook delivers a `data` list of invoice ids/objects;
        # accept either an inline object or a {data: [...]} envelope.
        if not payload:
            return []
        items = payload.get("data") if isinstance(payload, dict) and "data" in payload else [payload]
        items = [i for i in items if isinstance(i, dict)]
        now = datetime.now(timezone.utc)
        return [self._map_invoice(i, pulled_at=now) for i in items]

    # ----------------------------------------------------------------------- #
    # banking — bank accounts + CLABE (Belvo-specific, outside the invoice IF) #
    # ----------------------------------------------------------------------- #
    def list_bank_accounts(self) -> list[dict]:
        """Normalized payout accounts for the linked exporter (CLABE in MX)."""
        raw = (
            self._client().paginate("/api/accounts/", link=self._link_id())
            if self.config.live
            else _STUB_ACCOUNTS
        )
        return [_map_account(a) for a in raw]

    # ----------------------------------------------------------------------- #
    # mapping: Belvo JSON → canonical (defensive; never trusts field presence) #
    # ----------------------------------------------------------------------- #
    def _map_invoice(self, item: dict, *, pulled_at: datetime) -> CanonicalInvoice:
        receiver_rfc = (item.get("receiver_id") or "").upper()
        # Foreign receptor (export): SAT's generic foreign RFC, or a non-MX residence.
        is_foreign = receiver_rfc == "XEXX010101000" or bool(item.get("_receiver_foreign"))
        method_raw = (item.get("payment_method") or item.get("payment_type_description") or "PPD").upper()
        method = (
            PaymentMethod.PPD if "PPD" in method_raw or "DEFERRED" in method_raw
            else PaymentMethod.PUE if "PUE" in method_raw or "SINGLE" in method_raw
            else PaymentMethod.UNKNOWN
        )
        return CanonicalInvoice(
            source_connector=self.descriptor.key,
            external_id=str(item.get("id", "")),
            data_quality=DataQuality.CFDI_AT_SOURCE,
            pulled_at=pulled_at,
            uuid=item.get("invoice_identification", "") or item.get("uuid", ""),
            issuer=PartyRef(
                rfc=item.get("sender_id", ""),
                name=item.get("sender_name", ""),
                country="MX",
            ),
            recipient=PartyRef(
                rfc=receiver_rfc,
                name=item.get("receiver_name", ""),
                country="US" if is_foreign else "MX",
                foreign_tax_id=item.get("_receiver_foreign_tax_id", ""),
            ),
            total=_dec(item.get("total_amount")),
            currency=(item.get("currency") or "MXN").upper(),
            subtotal=_maybe_decimal(item.get("subtotal_amount")),
            issue_date=_maybe_date(item.get("invoice_date")),
            due_date=_maybe_date(item.get("due_date") or item.get("payment_due_date")),
            payment_method=method,
            payment_form=str(item.get("payment_form") or ""),
            cfdi_type=_map_cfdi_type(item.get("cfdi_type") or "I"),
            serie=str(item.get("serie", "")),
            folio=str(item.get("folio", "")),
            uso_cfdi=str(item.get("cfdi_use", "")),
            seal_last8=_last8(item.get("certification_stamp") or ""),
            source_cfdi_status=_norm_status(item.get("status", "unknown")),
            has_payment_complement=bool(item.get("_has_payment_complement", False)),
            has_export_complement=is_foreign,
            xml_url=str(item.get("xml") or ""),
            pdf_url=str(item.get("pdf") or ""),
            raw=item,
        )


# --------------------------------------------------------------------------- #
# bank account mapping → a small normalized payout-account shape               #
# --------------------------------------------------------------------------- #
def _map_account(a: dict) -> dict:
    """Belvo account → the fields the client UI needs to show/verify a payout dest."""
    public_name = (a.get("public_identification_name") or "CLABE").upper()
    return {
        "id": a.get("id", ""),
        "institution": (a.get("institution") or {}).get("name") if isinstance(a.get("institution"), dict) else a.get("institution", ""),
        "name": a.get("name", ""),
        "category": a.get("category", ""),
        "currency": (a.get("currency") or "MXN").upper(),
        "clabe": a.get("public_identification_value") or a.get("internal_identification") or a.get("number") or "",
        "identifier_kind": public_name,            # "CLABE" in MX
        "balance_current": _maybe_decimal((a.get("balance") or {}).get("current") if isinstance(a.get("balance"), dict) else a.get("balance")),
        "raw": a,
    }


# --------------------------------------------------------------------------- #
# small mapping helpers (mirror facturama's defensive style)                   #
# --------------------------------------------------------------------------- #
def _dec(v) -> Decimal:
    return Decimal(str(v if v not in (None, "") else "0"))


def _maybe_decimal(v) -> Optional[Decimal]:
    return None if v in (None, "") else Decimal(str(v))


def _maybe_date(v) -> Optional[date]:
    if not v:
        return None
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).date()
    except ValueError:
        try:
            return datetime.strptime(str(v)[:10], "%Y-%m-%d").date()
        except ValueError:
            return None


def _last8(s: str) -> str:
    return (s or "")[-8:]


def _norm_status(s: str) -> str:
    s = (s or "").strip().lower()
    if s in ("active", "vigente", "valid", "paid", "open"):
        return "vigente"
    if s in ("canceled", "cancelled", "cancelado"):
        return "cancelado"
    return "unknown"


def _map_cfdi_type(s: str) -> CfdiType:
    s = (s or "I").strip().upper()
    try:
        return CfdiType(s[0])
    except (ValueError, IndexError):
        return CfdiType.UNKNOWN


# --------------------------------------------------------------------------- #
# STUB FIXTURES — Belvo-shaped CFDI + account payloads so demo/CI run offline. #
# Fabricated samples (NOT real taxpayers); RFCs are SAT's documented generics. #
# Field names mirror Belvo's documented shape (VERIFY in sandbox).             #
# --------------------------------------------------------------------------- #
_STUB_CFDI_FEED: list[dict] = [
    {
        "id": "blv_inv_0001",
        "invoice_identification": "5f3b9c2a-1e7d-4a9f-9b2c-7e1a4d6f8c10",
        "type": "OUTFLOW",
        "status": "vigente",
        "invoice_date": "2026-06-01",
        "due_date": "2026-08-30",
        "currency": "USD",
        "payment_method": "PPD",          # deferred → financeable
        "payment_type_description": "Pago en parcialidades o diferido",
        "total_amount": "145000.00",
        "subtotal_amount": "145000.00",
        "sender_id": "EKU9003173C9",
        "sender_name": "Aceros de Monterrey SA de CV",
        "receiver_id": "XEXX010101000",   # generic foreign-receptor RFC → export
        "receiver_name": "Caterpillar Inc",
        "_receiver_foreign": True,
        "_receiver_foreign_tax_id": "98-7654321",
        "cfdi_use": "S01",
        "cfdi_type": "I",
        "certification_stamp": "Zx91KpQ7",
        "_has_payment_complement": False,
    },
    {
        "id": "blv_inv_0002",
        "invoice_identification": "a1c4e8b2-9d3f-4c71-8a0e-2b6d9f1c3e55",
        "type": "OUTFLOW",
        "status": "vigente",
        "invoice_date": "2026-06-05",
        "due_date": "2026-09-03",
        "currency": "USD",
        "payment_method": "PPD",
        "total_amount": "98500.00",
        "sender_id": "EKU9003173C9",
        "sender_name": "Aceros de Monterrey SA de CV",
        "receiver_id": "XEXX010101000",
        "receiver_name": "John Deere & Co",
        "_receiver_foreign": True,
        "cfdi_use": "S01",
        "cfdi_type": "I",
        "certification_stamp": "Lm22Tg8r",
        "_has_payment_complement": False,
    },
    {
        # PUE (paid in one exhibition) → NOT a deferred receivable; pre-screen rejects.
        "id": "blv_inv_0003",
        "invoice_identification": "c9f1a3d5-7b2e-4f88-9c01-5a7e3b1d2f44",
        "type": "OUTFLOW",
        "status": "vigente",
        "invoice_date": "2026-06-10",
        "currency": "MXN",
        "payment_method": "PUE",
        "total_amount": "23000.00",
        "sender_id": "EKU9003173C9",
        "sender_name": "Aceros de Monterrey SA de CV",
        "receiver_id": "XAXX010101000",
        "receiver_name": "Cliente Nacional",
        "cfdi_use": "G03",
        "cfdi_type": "I",
        "certification_stamp": "Qw88Nb1z",
        "_has_payment_complement": False,
    },
]

_STUB_ACCOUNTS: list[dict] = [
    {
        "id": "blv_acc_usd",
        "institution": {"name": "BBVA Mexico"},
        "name": "Cuenta Operativa USD",
        "category": "CHECKING_ACCOUNT",
        "currency": "USD",
        "public_identification_name": "CLABE",
        "public_identification_value": "012180001509876543",
        "balance": {"current": "18420.55"},
    },
    {
        "id": "blv_acc_mxn",
        "institution": {"name": "BBVA Mexico"},
        "name": "Cuenta Operativa MXN",
        "category": "CHECKING_ACCOUNT",
        "currency": "MXN",
        "public_identification_name": "CLABE",
        "public_identification_value": "012180001501234567",
        "balance": {"current": "305120.00"},
    },
]
