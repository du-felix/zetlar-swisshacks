# Invoice Confirmation Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require a buyer + bank co-signed (DocuSign-style) confirmation, anchored best-effort as an XLS-70 Credential, before any invoice can be financed.

**Architecture:** A new `InvoiceConfirmation` model (1:1 with `Invoice`) tracks a two-signer envelope. Counterparties sign via token-gated, fiat-only endpoints; the second signature flips status to `CONFIRMED` and triggers a best-effort on-chain credential anchor (Postgres stays authoritative). `financing.finance_invoice` gains one precondition: refuse unless the invoice is `CONFIRMED`. The autonomous agent inherits the gate because it finances through the same path.

**Tech Stack:** Django 5 + DRF, `xrpl-py` v5 (existing XLS-70 helpers in `apps/xrpl_gateway/services.py`), React + Vite + TypeScript frontend.

## Global Constraints

- **Backend tests use Django `TestCase`** (`python manage.py test apps.invoices`), not pytest. Use `from unittest import mock`.
- **All `xrpl-py` calls go through `apps/xrpl_gateway/services.py`** — never call `xrpl-py` directly from `invoices`.
- **Postgres is authoritative; on-chain anchor is best-effort** — a credential failure must never change a confirmation's status or raise.
- **Counterparty-facing payloads (`/api/confirm/...`) must contain zero blockchain fields** — no tx hashes, no wallet addresses, no credential data.
- **Money/decimals use `Decimal`/strings.** Tokens use `secrets.token_urlsafe(32)`.
- **Frontend API calls go through the `req<T>` client** in `frontend/src/dashboard/data/api.ts`.
- **No new dependencies.** Stdlib `hashlib`, `secrets` only.

## File Structure

| File | Responsibility |
| ---- | -------------- |
| `backend/apps/invoices/models.py` (modify) | Add `InvoiceConfirmation` model |
| `backend/apps/invoices/migrations/000X_invoiceconfirmation.py` (create) | Schema migration |
| `backend/apps/invoices/confirmation.py` (create) | Document builder, envelope open, sign + transition, best-effort on-chain anchor |
| `backend/apps/invoices/financing.py` (modify) | `_ensure_confirmed()` gate + call in `finance_invoice` |
| `backend/apps/invoices/serializers.py` (modify) | `InvoiceConfirmationSerializer` (operator) + `CounterpartyDocumentSerializer` (fiat-only) |
| `backend/apps/invoices/views.py` (modify) | Operator confirmation actions on `InvoiceViewSet` |
| `backend/apps/invoices/confirm_views.py` (create) | Token-gated counterparty `GET`/`sign` views |
| `backend/apps/invoices/urls.py` (modify) | Wire `/confirm/<token>/` routes |
| `backend/apps/invoices/management/commands/seed_demo.py` (modify) | Add `bank` wallet |
| `backend/apps/invoices/tests_confirmation.py` (create) | All backend tests for this feature |
| `frontend/src/dashboard/data/api.ts` (modify) | Typed confirmation client methods |
| `frontend/src/confirm/ConfirmPortal.tsx` (create) | Standalone fiat counterparty portal |
| `frontend/src/App.tsx` (modify) | Mount `ConfirmPortal` when path starts with `/confirm/` |

---

### Task 1: `InvoiceConfirmation` model + migration

**Files:**
- Modify: `backend/apps/invoices/models.py`
- Create: `backend/apps/invoices/migrations/000X_invoiceconfirmation.py` (via makemigrations)
- Test: `backend/apps/invoices/tests_confirmation.py`

**Interfaces:**
- Produces: `InvoiceConfirmation` model with `Status` choices `PENDING|PARTIALLY_SIGNED|CONFIRMED|DECLINED|EXPIRED`; fields `invoice` (OneToOne, related_name `confirmation`), `status`, `document_hash`, `buyer_token`, `buyer_signer_name`, `buyer_signed_at`, `bank_token`, `bank_signer_name`, `bank_signed_at`, `credential_type`, `credential_tx_hash`, `credential_accepted`, `created_at`, `updated_at`. Property `both_signed -> bool`.

- [ ] **Step 1: Write the failing test**

Append to `backend/apps/invoices/tests_confirmation.py`:

```python
from decimal import Decimal

from django.test import TestCase

from apps.invoices.models import Invoice, InvoiceConfirmation


def make_invoice(**kw) -> Invoice:
    defaults = dict(
        reference="INV-T1", debtor_name="ACME Corp", creditor_name="Zetlar SA",
        amount=Decimal("100000.00"), currency="USD", creditor_address="rExporter",
    )
    defaults.update(kw)
    return Invoice.objects.create(**defaults)


class InvoiceConfirmationModelTest(TestCase):
    def test_defaults_and_both_signed(self):
        inv = make_invoice()
        conf = InvoiceConfirmation.objects.create(
            invoice=inv, document_hash="abc",
            buyer_token="bt", bank_token="kt",
            credential_type="INVOICE_CONFIRMED_INV-T1",
        )
        self.assertEqual(conf.status, InvoiceConfirmation.Status.PENDING)
        self.assertFalse(conf.both_signed)
        self.assertIs(inv.confirmation, conf)  # reverse OneToOne accessor
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation -v 2`
Expected: FAIL — `ImportError: cannot import name 'InvoiceConfirmation'`.

- [ ] **Step 3: Add the model**

Append to `backend/apps/invoices/models.py`:

```python
class InvoiceConfirmation(models.Model):
    """
    A DocuSign-style two-signer confirmation envelope for one invoice.

    The buyer (US debtor) and the buyer's bank each sign, via token-gated,
    fiat-only endpoints, that the receivable is genuine and will be paid to the
    factor at maturity. When both have signed, the confirmation is CONFIRMED and
    a best-effort XLS-70 Credential is anchored on XRPL. Postgres is the
    authoritative record; the credential is verifiable proof, not a dependency.

    This is the gate apps.invoices.financing.finance_invoice reads before any
    advance is originated.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PARTIALLY_SIGNED = "partially_signed", "Partially signed"
        CONFIRMED = "confirmed", "Confirmed"
        DECLINED = "declined", "Declined"
        EXPIRED = "expired", "Expired"

    invoice = models.OneToOneField(
        Invoice, on_delete=models.CASCADE, related_name="confirmation"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    document_hash = models.CharField(max_length=64)  # sha256 hex of the signed document

    buyer_token = models.CharField(max_length=64, unique=True, db_index=True)
    buyer_signer_name = models.CharField(max_length=200, blank=True)
    buyer_signed_at = models.DateTimeField(null=True, blank=True)

    bank_token = models.CharField(max_length=64, unique=True, db_index=True)
    bank_signer_name = models.CharField(max_length=200, blank=True)
    bank_signed_at = models.DateTimeField(null=True, blank=True)

    # Best-effort on-chain anchor (XLS-70 Credential). Never blocks confirmation.
    credential_type = models.CharField(max_length=64)
    credential_tx_hash = models.CharField(max_length=80, blank=True)
    credential_accepted = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def both_signed(self) -> bool:
        return bool(self.buyer_signed_at and self.bank_signed_at)

    def __str__(self) -> str:
        return f"Confirmation({self.invoice.reference}: {self.status})"
```

- [ ] **Step 4: Generate the migration**

Run: `cd backend && python manage.py makemigrations invoices`
Expected: creates `apps/invoices/migrations/000X_invoiceconfirmation.py` ("Create model InvoiceConfirmation").

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation -v 2`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/apps/invoices/models.py backend/apps/invoices/migrations/ backend/apps/invoices/tests_confirmation.py
git commit -m "feat(invoices): add InvoiceConfirmation model"
```

---

### Task 2: Document builder, envelope open, sign + transition, on-chain anchor

**Files:**
- Create: `backend/apps/invoices/confirmation.py`
- Test: `backend/apps/invoices/tests_confirmation.py`

**Interfaces:**
- Consumes: `InvoiceConfirmation`, `Invoice` (Task 1); `apps.xrpl_gateway.services.issue_credential/accept_credential` (existing); `apps.xrpl_gateway.models.XrplWallet`.
- Produces:
  - `class ConfirmationError(Exception)`
  - `build_document(invoice) -> str` — canonical fiat document text incl. assignment clause.
  - `open_envelope(invoice) -> InvoiceConfirmation` — idempotent; reuses a non-terminal envelope, recreates from `DECLINED`/`EXPIRED`.
  - `sign(token, signer_name, decision="sign") -> tuple[InvoiceConfirmation, str]` — returns `(conf, role)` where role is `"buyer"|"bank"`; raises `ConfirmationError` on unknown token / empty name on a sign.
  - `_anchor_on_chain(conf) -> None` — best-effort; swallows all exceptions.

- [ ] **Step 1: Write the failing tests**

Append to `backend/apps/invoices/tests_confirmation.py`:

```python
from unittest import mock

from apps.invoices import confirmation as C


class DocumentTest(TestCase):
    def test_document_is_deterministic_and_has_assignment_clause(self):
        inv = make_invoice(reference="INV-DOC")
        doc1 = C.build_document(inv)
        doc2 = C.build_document(inv)
        self.assertEqual(doc1, doc2)
        self.assertIn("INV-DOC", doc1)
        self.assertIn("ACME Corp", doc1)          # buyer
        self.assertIn("Zetlar SA", doc1)          # seller
        self.assertIn("pay Float directly", doc1.lower().replace("  ", " "))


class OpenEnvelopeTest(TestCase):
    def test_open_creates_pending_envelope_with_two_tokens(self):
        inv = make_invoice(reference="INV-OPEN")
        conf = C.open_envelope(inv)
        self.assertEqual(conf.status, InvoiceConfirmation.Status.PENDING)
        self.assertTrue(conf.buyer_token)
        self.assertTrue(conf.bank_token)
        self.assertNotEqual(conf.buyer_token, conf.bank_token)
        self.assertEqual(conf.credential_type, "INVOICE_CONFIRMED_INV-OPEN")
        self.assertEqual(len(conf.document_hash), 64)

    def test_open_is_idempotent(self):
        inv = make_invoice(reference="INV-IDEM")
        first = C.open_envelope(inv)
        second = C.open_envelope(inv)
        self.assertEqual(first.pk, second.pk)
        self.assertEqual(first.buyer_token, second.buyer_token)


class SignTest(TestCase):
    def setUp(self):
        self.inv = make_invoice(reference="INV-SIGN")
        self.conf = C.open_envelope(self.inv)

    def test_first_signature_partially_signs(self):
        conf, role = C.sign(self.conf.buyer_token, "Jane Buyer")
        self.assertEqual(role, "buyer")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.PARTIALLY_SIGNED)
        self.assertEqual(conf.buyer_signer_name, "Jane Buyer")
        self.assertIsNotNone(conf.buyer_signed_at)

    @mock.patch.object(C, "_anchor_on_chain")
    def test_second_signature_confirms_and_anchors(self, anchor):
        C.sign(self.conf.buyer_token, "Jane Buyer")
        conf, role = C.sign(self.conf.bank_token, "BBVA Trade Desk")
        self.assertEqual(role, "bank")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.CONFIRMED)
        anchor.assert_called_once()

    def test_decline_sets_declined_and_does_not_anchor(self):
        with mock.patch.object(C, "_anchor_on_chain") as anchor:
            conf, _ = C.sign(self.conf.buyer_token, "Jane Buyer", decision="decline")
        self.assertEqual(conf.status, InvoiceConfirmation.Status.DECLINED)
        anchor.assert_not_called()

    def test_unknown_token_raises(self):
        with self.assertRaises(C.ConfirmationError):
            C.sign("not-a-real-token", "Nobody")

    def test_empty_name_on_sign_raises(self):
        with self.assertRaises(C.ConfirmationError):
            C.sign(self.conf.buyer_token, "   ")


class AnchorTest(TestCase):
    def test_anchor_is_best_effort_when_wallets_missing(self):
        # No XrplWallet rows exist → anchor must swallow and not raise.
        inv = make_invoice(reference="INV-ANCHOR")
        conf = C.open_envelope(inv)
        C._anchor_on_chain(conf)  # must not raise
        conf.refresh_from_db()
        self.assertFalse(conf.credential_accepted)

    def test_anchor_records_tx_on_success(self):
        from apps.xrpl_gateway.models import XrplWallet
        XrplWallet.objects.create(label="bank", address="rBank", seed="sBank")
        XrplWallet.objects.create(label="exp", address="rExporter", seed="sExp")
        inv = make_invoice(reference="INV-OK")
        conf = C.open_envelope(inv)
        fake = mock.Mock(validated=True, tx_hash="HASH123")
        with mock.patch("apps.invoices.confirmation.services.issue_credential", return_value=fake), \
             mock.patch("apps.invoices.confirmation.services.accept_credential") as acc:
            C._anchor_on_chain(conf)
        conf.refresh_from_db()
        self.assertEqual(conf.credential_tx_hash, "HASH123")
        self.assertTrue(conf.credential_accepted)
        acc.assert_called_once()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation -v 2`
Expected: FAIL — `ModuleNotFoundError: No module named 'apps.invoices.confirmation'`.

- [ ] **Step 3: Implement `confirmation.py`**

Create `backend/apps/invoices/confirmation.py`:

```python
"""
DocuSign-style invoice confirmation: open an envelope, capture the buyer's and
the bank's signatures, and (best-effort) anchor the completed confirmation on
XRPL as an XLS-70 Credential.

Postgres is authoritative. The on-chain anchor mirrors the tokenize_receivable
pattern in financing.py: a Devnet failure must never change a confirmation's
status or raise. The financing gate (financing._ensure_confirmed) reads the
CONFIRMED status this module produces.
"""
from __future__ import annotations

import hashlib
import secrets

from django.db.models import Q
from django.utils import timezone

from apps.xrpl_gateway import services
from apps.xrpl_gateway.models import XrplWallet

from .models import Invoice, InvoiceConfirmation


class ConfirmationError(Exception):
    """A confirmation precondition was not met (caller maps to 4xx)."""


def build_document(invoice: Invoice) -> str:
    """Canonical, fiat-only confirmation text. No blockchain references."""
    due = invoice.due_date.isoformat() if invoice.due_date else "on agreed terms"
    return (
        "RECEIVABLE CONFIRMATION & NOTICE OF ASSIGNMENT\n"
        f"Invoice reference: {invoice.reference}\n"
        f"Buyer (debtor): {invoice.debtor_name}\n"
        f"Seller (creditor): {invoice.creditor_name}\n"
        f"Amount: {invoice.amount} {invoice.currency}\n"
        f"Due date: {due}\n"
        "\n"
        "By signing, the buyer confirms this is a genuine payable they owe, and "
        "agrees that this receivable has been assigned to Float — so at maturity "
        "the buyer will pay Float directly, not the seller. The buyer's bank "
        "co-signs to attest the payable is genuine.\n"
    )


def _document_hash(invoice: Invoice) -> str:
    return hashlib.sha256(build_document(invoice).encode("utf-8")).hexdigest()


def open_envelope(invoice: Invoice) -> InvoiceConfirmation:
    """
    Create (or reuse) the confirmation envelope for an invoice. Idempotent: a
    non-terminal envelope is returned as-is; a DECLINED/EXPIRED one is reset to
    PENDING with fresh tokens so it can be re-sent.
    """
    terminal = (InvoiceConfirmation.Status.DECLINED, InvoiceConfirmation.Status.EXPIRED)
    conf = getattr(invoice, "confirmation", None)
    if conf is not None and conf.status not in terminal:
        return conf

    fields = dict(
        status=InvoiceConfirmation.Status.PENDING,
        document_hash=_document_hash(invoice),
        buyer_token=secrets.token_urlsafe(32),
        bank_token=secrets.token_urlsafe(32),
        credential_type=f"INVOICE_CONFIRMED_{invoice.reference}"[:64],
        buyer_signer_name="", buyer_signed_at=None,
        bank_signer_name="", bank_signed_at=None,
        credential_tx_hash="", credential_accepted=False,
    )
    if conf is not None:  # reset a terminal envelope
        for k, v in fields.items():
            setattr(conf, k, v)
        conf.save()
        return conf
    return InvoiceConfirmation.objects.create(invoice=invoice, **fields)


def sign(token: str, signer_name: str, decision: str = "sign"):
    """Record one party's signature (or decline). Returns (confirmation, role)."""
    conf = InvoiceConfirmation.objects.filter(
        Q(buyer_token=token) | Q(bank_token=token)
    ).select_related("invoice").first()
    if conf is None:
        raise ConfirmationError("Unknown confirmation token.")
    role = "buyer" if conf.buyer_token == token else "bank"

    if decision == "decline":
        conf.status = InvoiceConfirmation.Status.DECLINED
        conf.save(update_fields=["status", "updated_at"])
        return conf, role

    name = (signer_name or "").strip()
    if not name:
        raise ConfirmationError("A signer name is required to sign.")

    now = timezone.now()
    if role == "buyer":
        conf.buyer_signer_name, conf.buyer_signed_at = name, now
    else:
        conf.bank_signer_name, conf.bank_signed_at = name, now

    conf.status = (
        InvoiceConfirmation.Status.CONFIRMED
        if conf.both_signed
        else InvoiceConfirmation.Status.PARTIALLY_SIGNED
    )
    conf.save()

    if conf.status == InvoiceConfirmation.Status.CONFIRMED:
        _anchor_on_chain(conf)
    return conf, role


def _anchor_on_chain(conf: InvoiceConfirmation) -> None:
    """
    Best-effort XLS-70 anchor: the bank wallet issues a Credential to the
    exporter; the exporter accepts. Any failure is swallowed — the confirmation
    stays CONFIRMED regardless (Postgres is authoritative).
    """
    try:
        bank = XrplWallet.objects.get(label="bank")
        exporter = XrplWallet.objects.get(address=conf.invoice.creditor_address)
    except XrplWallet.DoesNotExist:
        return
    try:
        res = services.issue_credential(bank.seed, exporter.address, conf.credential_type)
        if not getattr(res, "validated", False):
            return
        services.accept_credential(exporter.seed, bank.address, conf.credential_type)
        conf.credential_tx_hash = res.tx_hash
        conf.credential_accepted = True
        conf.save(update_fields=["credential_tx_hash", "credential_accepted", "updated_at"])
    except Exception:  # bleeding-edge primitive / Devnet flake — degrade gracefully
        return
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation -v 2`
Expected: PASS (all Task 1 + Task 2 tests).

- [ ] **Step 5: Commit**

```bash
git add backend/apps/invoices/confirmation.py backend/apps/invoices/tests_confirmation.py
git commit -m "feat(invoices): confirmation envelope, signing, best-effort XLS-70 anchor"
```

---

### Task 3: The financing gate

**Files:**
- Modify: `backend/apps/invoices/financing.py`
- Test: `backend/apps/invoices/tests_confirmation.py`

**Interfaces:**
- Consumes: `InvoiceConfirmation` (Task 1), `FinancingError` (existing in `financing.py`).
- Produces: `_ensure_confirmed(invoice) -> None` — raises `FinancingError` unless the invoice has a `CONFIRMED` confirmation. Called at the top of `finance_invoice`.

- [ ] **Step 1: Write the failing tests**

Append to `backend/apps/invoices/tests_confirmation.py`:

```python
from apps.invoices import confirmation as C2
from apps.invoices.financing import FinancingError, _ensure_confirmed


class GateTest(TestCase):
    def test_no_confirmation_raises(self):
        inv = make_invoice(reference="INV-GATE-1")
        with self.assertRaises(FinancingError):
            _ensure_confirmed(inv)

    def test_pending_confirmation_raises(self):
        inv = make_invoice(reference="INV-GATE-2")
        C2.open_envelope(inv)
        inv.refresh_from_db()
        with self.assertRaises(FinancingError):
            _ensure_confirmed(inv)

    def test_confirmed_passes(self):
        inv = make_invoice(reference="INV-GATE-3")
        conf = C2.open_envelope(inv)
        conf.status = InvoiceConfirmation.Status.CONFIRMED
        conf.save()
        inv.refresh_from_db()
        self.assertIsNone(_ensure_confirmed(inv))  # does not raise
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation.GateTest -v 2`
Expected: FAIL — `ImportError: cannot import name '_ensure_confirmed'`.

- [ ] **Step 3: Add the gate and call it**

In `backend/apps/invoices/financing.py`, add the import near the existing model import:

```python
from .models import Invoice, InvoiceConfirmation
```

Add the helper after the `FinancingError` class definition:

```python
def _ensure_confirmed(invoice: Invoice) -> None:
    """Refuse to finance an invoice the buyer + bank have not co-confirmed."""
    conf = getattr(invoice, "confirmation", None)
    if conf is None or conf.status != InvoiceConfirmation.Status.CONFIRMED:
        raise FinancingError(
            "Invoice is not buyer/bank-confirmed — cannot finance."
        )
```

In `finance_invoice`, immediately after the existing `creditor_address` check
(`raise FinancingError("Invoice has no creditor_address to pay.")`), add:

```python
    _ensure_confirmed(invoice)
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation.GateTest -v 2`
Expected: PASS.

- [ ] **Step 5: Run the full app test suite (no regressions)**

Run: `cd backend && python manage.py test apps.invoices apps.agent -v 1`
Expected: PASS. (If any pre-existing agent/financing test calls `finance_invoice` on an unconfirmed invoice, it must be updated to open + confirm first — note it in the commit.)

- [ ] **Step 6: Commit**

```bash
git add backend/apps/invoices/financing.py backend/apps/invoices/tests_confirmation.py
git commit -m "feat(invoices): gate finance_invoice on a CONFIRMED confirmation"
```

---

### Task 4: Serializers, operator actions, and counterparty endpoints

**Files:**
- Modify: `backend/apps/invoices/serializers.py`
- Modify: `backend/apps/invoices/views.py`
- Create: `backend/apps/invoices/confirm_views.py`
- Modify: `backend/apps/invoices/urls.py`
- Test: `backend/apps/invoices/tests_confirmation.py`

**Interfaces:**
- Consumes: `confirmation.open_envelope/sign/build_document/ConfirmationError` (Task 2), `InvoiceConfirmation` (Task 1).
- Produces (HTTP):
  - `POST /api/invoices/<id>/confirmation/` → `{confirmation: {...}, buyer_link, bank_link}` (operator; contains tokens).
  - `GET  /api/invoices/<id>/confirmation/` → `{confirmation: {...}}` or `404`.
  - `GET  /api/confirm/<token>/` → fiat-only `{role, status, signed, document: {...}}` (no blockchain fields).
  - `POST /api/confirm/<token>/sign/` body `{signer_name, decision}` → fiat-only `{role, status, signed}`.

- [ ] **Step 1: Write the failing tests**

Append to `backend/apps/invoices/tests_confirmation.py`:

```python
import json

from rest_framework.test import APIClient


class EndpointTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.inv = make_invoice(reference="INV-API")

    def test_operator_opens_envelope_and_gets_links(self):
        r = self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        self.assertIn("/confirm/", body["buyer_link"])
        self.assertIn("/confirm/", body["bank_link"])
        self.assertEqual(body["confirmation"]["status"], "pending")

    def test_counterparty_get_is_fiat_only(self):
        self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        conf = self.inv.confirmation
        r = self.client.get(f"/api/confirm/{conf.buyer_token}/")
        self.assertEqual(r.status_code, 200, r.content)
        body = r.json()
        self.assertEqual(body["role"], "buyer")
        self.assertIn("amount", body["document"])
        # No blockchain fields leak to the counterparty.
        blob = json.dumps(body).lower()
        for banned in ("credential", "tx_hash", "ledger", "xrpl", "wallet", "token"):
            self.assertNotIn(banned, blob)

    def test_both_sign_confirms_via_http(self):
        self.client.post(f"/api/invoices/{self.inv.id}/confirmation/")
        conf = self.inv.confirmation
        r1 = self.client.post(
            f"/api/confirm/{conf.buyer_token}/sign/",
            {"signer_name": "Jane Buyer", "decision": "sign"}, format="json")
        self.assertEqual(r1.json()["status"], "partially_signed")
        with mock.patch("apps.invoices.confirmation._anchor_on_chain"):
            r2 = self.client.post(
                f"/api/confirm/{conf.bank_token}/sign/",
                {"signer_name": "BBVA Desk", "decision": "sign"}, format="json")
        self.assertEqual(r2.json()["status"], "confirmed")

    def test_unknown_token_404(self):
        r = self.client.get("/api/confirm/nope/")
        self.assertEqual(r.status_code, 404)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation.EndpointTest -v 2`
Expected: FAIL — `404` (routes not registered).

- [ ] **Step 3: Add the serializers**

Append to `backend/apps/invoices/serializers.py`:

```python
from .models import InvoiceConfirmation


class InvoiceConfirmationSerializer(serializers.ModelSerializer):
    """Operator-facing — includes signed state (but not the raw tokens)."""

    both_signed = serializers.BooleanField(read_only=True)

    class Meta:
        model = InvoiceConfirmation
        fields = [
            "status", "document_hash", "both_signed",
            "buyer_signer_name", "buyer_signed_at",
            "bank_signer_name", "bank_signed_at",
            "credential_type", "credential_tx_hash", "credential_accepted",
            "created_at", "updated_at",
        ]
```

- [ ] **Step 4: Add the operator actions to `InvoiceViewSet`**

In `backend/apps/invoices/views.py`, add imports:

```python
from . import confirmation
from .serializers import InvoiceConfirmationSerializer
```

Add this action to `InvoiceViewSet` (alongside `finance`/`settle`):

```python
    @action(detail=True, methods=["get", "post"], url_path="confirmation")
    def confirmation_envelope(self, request, pk=None):
        """GET current confirmation status, or POST to open/refresh the envelope."""
        invoice = self.get_object()
        if request.method == "POST":
            conf = confirmation.open_envelope(invoice)
            base = request.build_absolute_uri("/").rstrip("/")
            return Response(
                {
                    "confirmation": InvoiceConfirmationSerializer(conf).data,
                    "buyer_link": f"{base}/confirm/{conf.buyer_token}",
                    "bank_link": f"{base}/confirm/{conf.bank_token}",
                },
                status=status.HTTP_201_CREATED,
            )
        conf = getattr(invoice, "confirmation", None)
        if conf is None:
            return Response({"detail": "No confirmation opened."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"confirmation": InvoiceConfirmationSerializer(conf).data})
```

- [ ] **Step 5: Add the counterparty views**

Create `backend/apps/invoices/confirm_views.py`:

```python
"""
Token-gated, FIAT-ONLY counterparty endpoints. The buyer and the bank reach
these via a signing link. Payloads deliberately contain NO blockchain fields —
the counterparty never learns a ledger is involved.
"""
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from . import confirmation
from .confirmation import ConfirmationError
from .models import InvoiceConfirmation


def _role(conf: InvoiceConfirmation, token: str) -> str:
    return "buyer" if conf.buyer_token == token else "bank"


def _signed(conf: InvoiceConfirmation) -> dict:
    return {
        "buyer": bool(conf.buyer_signed_at),
        "bank": bool(conf.bank_signed_at),
    }


@api_view(["GET"])
def confirm_detail(request, token):
    conf = InvoiceConfirmation.objects.filter(
        Q(buyer_token=token) | Q(bank_token=token)
    ).select_related("invoice").first()
    if conf is None:
        return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
    inv = conf.invoice
    return Response({
        "role": _role(conf, token),
        "status": conf.status,
        "signed": _signed(conf),
        "document": {
            "reference": inv.reference,
            "buyer_name": inv.debtor_name,
            "seller_name": inv.creditor_name,
            "amount": str(inv.amount),
            "currency": inv.currency,
            "due_date": inv.due_date.isoformat() if inv.due_date else None,
            "text": confirmation.build_document(inv),
        },
    })


@api_view(["POST"])
def confirm_sign(request, token):
    try:
        conf, role = confirmation.sign(
            token,
            request.data.get("signer_name", ""),
            decision=request.data.get("decision", "sign"),
        )
    except ConfirmationError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    return Response({"role": role, "status": conf.status, "signed": _signed(conf)})
```

- [ ] **Step 6: Wire the URLs**

Replace `backend/apps/invoices/urls.py` with:

```python
from django.urls import path
from rest_framework.routers import DefaultRouter

from .confirm_views import confirm_detail, confirm_sign
from .views import InvoiceViewSet

router = DefaultRouter()
router.register("invoices", InvoiceViewSet, basename="invoice")

urlpatterns = [
    path("confirm/<str:token>/", confirm_detail),
    path("confirm/<str:token>/sign/", confirm_sign),
    *router.urls,
]
```

- [ ] **Step 7: Run tests to verify they pass**

Run: `cd backend && python manage.py test apps.invoices.tests_confirmation.EndpointTest -v 2`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add backend/apps/invoices/serializers.py backend/apps/invoices/views.py backend/apps/invoices/confirm_views.py backend/apps/invoices/urls.py backend/apps/invoices/tests_confirmation.py
git commit -m "feat(invoices): operator + fiat-only counterparty confirmation endpoints"
```

---

### Task 5: Seed the `bank` wallet

**Files:**
- Modify: `backend/apps/invoices/management/commands/seed_demo.py`

**Interfaces:**
- Consumes: existing `make_wallet(label)` helper and `DEMO_LABELS` in `seed_demo.py`.
- Produces: a faucet-funded `XrplWallet(label="bank")` so `_anchor_on_chain` can issue credentials in the live demo.

- [ ] **Step 1: Add `bank` to the demo labels**

In `backend/apps/invoices/management/commands/seed_demo.py`, find the `DEMO_LABELS`
list (used by `--reset` to delete prior wallets) and add `"bank"`:

```python
DEMO_LABELS = [..., "bank"]   # add "bank" alongside issuer/broker/exporter/buyer/mm/lenders
```

- [ ] **Step 2: Create the bank wallet during seeding**

Near where the other wallets are created with `make_wallet(...)` (e.g. after
`buyer = make_wallet("buyer")`), add:

```python
        bank = make_wallet("bank")   # buyer's bank — XLS-70 confirmation credential issuer
```

The bank only issues credentials (no token trust lines needed), so no further
setup is required.

- [ ] **Step 3: Verify it imports and the command is wired**

Run: `cd backend && python manage.py help seed_demo`
Expected: prints the command help with no import errors.

(Do NOT run `seed_demo` itself here — it hits the live Devnet faucet.)

- [ ] **Step 4: Commit**

```bash
git add backend/apps/invoices/management/commands/seed_demo.py
git commit -m "feat(invoices): seed a bank wallet as the confirmation credential issuer"
```

---

### Task 6: Frontend API client methods

**Files:**
- Modify: `frontend/src/dashboard/data/api.ts`

**Interfaces:**
- Consumes: the `req<T>` helper + `BASE` (existing in `api.ts`).
- Produces:
  - `interface ConfirmationStatus` and `interface ConfirmDocument`.
  - `openConfirmation(invoiceId: number): Promise<{ confirmation: ConfirmationStatus; buyer_link: string; bank_link: string }>`
  - `getConfirmation(invoiceId: number): Promise<{ confirmation: ConfirmationStatus }>`
  - `getConfirmDoc(token: string): Promise<ConfirmDocument>`
  - `signConfirmation(token: string, signer_name: string, decision: "sign" | "decline"): Promise<{ role: string; status: string; signed: { buyer: boolean; bank: boolean } }>`

- [ ] **Step 1: Add types and methods**

Append to `frontend/src/dashboard/data/api.ts`:

```typescript
export interface ConfirmationStatus {
  status: "pending" | "partially_signed" | "confirmed" | "declined" | "expired";
  both_signed: boolean;
  buyer_signer_name: string;
  buyer_signed_at: string | null;
  bank_signer_name: string;
  bank_signed_at: string | null;
  credential_tx_hash: string;
  credential_accepted: boolean;
}

export interface ConfirmDocument {
  role: "buyer" | "bank";
  status: string;
  signed: { buyer: boolean; bank: boolean };
  document: {
    reference: string;
    buyer_name: string;
    seller_name: string;
    amount: string;
    currency: string;
    due_date: string | null;
    text: string;
  };
}

export function openConfirmation(invoiceId: number) {
  return req<{ confirmation: ConfirmationStatus; buyer_link: string; bank_link: string }>(
    `/invoices/${invoiceId}/confirmation/`,
    { method: "POST" },
  );
}

export function getConfirmation(invoiceId: number) {
  return req<{ confirmation: ConfirmationStatus }>(`/invoices/${invoiceId}/confirmation/`);
}

export function getConfirmDoc(token: string) {
  return req<ConfirmDocument>(`/confirm/${token}/`);
}

export function signConfirmation(
  token: string,
  signer_name: string,
  decision: "sign" | "decline" = "sign",
) {
  return req<{ role: string; status: string; signed: { buyer: boolean; bank: boolean } }>(
    `/confirm/${token}/sign/`,
    { method: "POST", body: JSON.stringify({ signer_name, decision }) },
  );
}
```

- [ ] **Step 2: Type-check**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/dashboard/data/api.ts
git commit -m "feat(frontend): confirmation API client methods"
```

---

### Task 7: Counterparty fiat portal + routing

**Files:**
- Create: `frontend/src/confirm/ConfirmPortal.tsx`
- Modify: `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `getConfirmDoc`, `signConfirmation` (Task 6).
- Produces: a standalone, auth-free `ConfirmPortal` component rendered when `window.location.pathname` starts with `/confirm/`.

- [ ] **Step 1: Build the portal component**

Create `frontend/src/confirm/ConfirmPortal.tsx`:

```tsx
import { useEffect, useState } from "react";
import { getConfirmDoc, signConfirmation, type ConfirmDocument } from "../dashboard/data/api";

// Standalone, fiat-only confirmation page. The buyer / bank reach it via their
// signing link. Deliberately shows NO blockchain concepts.
export function ConfirmPortal({ token }: { token: string }) {
  const [doc, setDoc] = useState<ConfirmDocument | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    getConfirmDoc(token).then(setDoc).catch((e) => setError(String(e.message ?? e)));
  }, [token]);

  async function act(decision: "sign" | "decline") {
    try {
      const r = await signConfirmation(token, name, decision);
      setDone(r.status);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  }

  if (error) return <div style={wrap}><h2>Confirmation</h2><p style={{ color: "#b91c1c" }}>{error}</p></div>;
  if (!doc) return <div style={wrap}>Loading…</div>;
  if (done) {
    return (
      <div style={wrap}>
        <h2>Thank you</h2>
        <p>Your response has been recorded ({done.replace("_", " ")}).</p>
      </div>
    );
  }

  const d = doc.document;
  const alreadySigned = doc.signed[doc.role];
  return (
    <div style={wrap}>
      <h2>Receivable confirmation</h2>
      <p style={{ color: "#475569" }}>You are confirming as the <strong>{doc.role}</strong>.</p>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "16px 0" }}>
        <tbody>
          <Row k="Invoice" v={d.reference} />
          <Row k="Buyer" v={d.buyer_name} />
          <Row k="Seller" v={d.seller_name} />
          <Row k="Amount" v={`${d.amount} ${d.currency}`} />
          <Row k="Due date" v={d.due_date ?? "On agreed terms"} />
        </tbody>
      </table>
      <pre style={{ whiteSpace: "pre-wrap", background: "#f8fafc", padding: 12, borderRadius: 8, fontSize: 13 }}>
        {d.text}
      </pre>
      {alreadySigned ? (
        <p style={{ color: "#16a34a" }}>You have already signed this confirmation.</p>
      ) : (
        <>
          <input
            placeholder="Your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ width: "100%", padding: 10, margin: "8px 0", borderRadius: 8, border: "1px solid #cbd5e1" }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => act("sign")} disabled={!name.trim()} style={btnPrimary}>
              Confirm &amp; sign
            </button>
            <button onClick={() => act("decline")} style={btnGhost}>Decline</button>
          </div>
        </>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td style={{ padding: "6px 8px", color: "#64748b" }}>{k}</td>
      <td style={{ padding: "6px 8px", fontWeight: 600 }}>{v}</td>
    </tr>
  );
}

const wrap: React.CSSProperties = {
  maxWidth: 560, margin: "48px auto", padding: 24, background: "#fff",
  borderRadius: 12, boxShadow: "0 1px 3px rgba(0,0,0,0.1)", fontFamily: "system-ui, sans-serif",
};
const btnPrimary: React.CSSProperties = {
  padding: "10px 16px", background: "#1d4ed8", color: "#fff", border: 0, borderRadius: 8, cursor: "pointer",
};
const btnGhost: React.CSSProperties = {
  padding: "10px 16px", background: "#f1f5f9", color: "#334155", border: 0, borderRadius: 8, cursor: "pointer",
};
```

- [ ] **Step 2: Mount the portal by path in `App.tsx`**

In `frontend/src/App.tsx`, add the import at the top:

```tsx
import { ConfirmPortal } from "./confirm/ConfirmPortal";
```

At the very start of the `App` function body (before `return <AuthProvider>...`), add:

```tsx
  const path = window.location.pathname;
  if (path.startsWith("/confirm/")) {
    const token = path.replace(/^\/confirm\//, "").replace(/\/$/, "");
    return <ConfirmPortal token={token} />;
  }
```

- [ ] **Step 3: Type-check and build**

Run: `cd frontend && npx tsc --noEmit && npm run build`
Expected: builds with no errors.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/confirm/ConfirmPortal.tsx frontend/src/App.tsx
git commit -m "feat(frontend): standalone fiat-only counterparty confirmation portal"
```

---

### Task 8: Operator "Request confirmation" + finance gating in the invoices screen

**Files:**
- Modify: `frontend/src/tenant/screens/Invoices.tsx`

**Interfaces:**
- Consumes: `openConfirmation`, `getConfirmation`, `ConfirmationStatus` (Task 6); the existing finance call in this screen.
- Produces: a "Request confirmation" control that opens the envelope and surfaces the two signing links + signed state; the existing Finance control is disabled unless `confirmation.status === "confirmed"`.

- [ ] **Step 1: Read the screen to find the finance control and per-invoice render**

Run: `cd frontend && sed -n '1,60p' src/tenant/screens/Invoices.tsx`
Identify (a) where a single invoice row/card renders, (b) the handler that calls the finance endpoint, and (c) how it imports from `../../dashboard/data/api`.

- [ ] **Step 2: Add confirmation state + handler**

In `frontend/src/tenant/screens/Invoices.tsx`, import the new methods:

```tsx
import { openConfirmation, getConfirmation, type ConfirmationStatus } from "../../dashboard/data/api";
```

Add component state keyed by invoice id (place near the other `useState` hooks):

```tsx
  const [confs, setConfs] = useState<Record<number, ConfirmationStatus | undefined>>({});
  const [links, setLinks] = useState<Record<number, { buyer: string; bank: string }>>({});

  async function requestConfirmation(invoiceId: number) {
    const r = await openConfirmation(invoiceId);
    setConfs((c) => ({ ...c, [invoiceId]: r.confirmation }));
    setLinks((l) => ({ ...l, [invoiceId]: { buyer: r.buyer_link, bank: r.bank_link } }));
  }

  async function refreshConfirmation(invoiceId: number) {
    try {
      const r = await getConfirmation(invoiceId);
      setConfs((c) => ({ ...c, [invoiceId]: r.confirmation }));
    } catch { /* no envelope yet */ }
  }
```

- [ ] **Step 3: Render the control per invoice and gate Finance**

In the per-invoice render (for a `draft` invoice), add before the Finance button:

```tsx
  {(() => {
    const conf = confs[inv.id];
    const confirmed = conf?.status === "confirmed";
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {!conf && (
          <button onClick={() => requestConfirmation(inv.id)}>Request confirmation</button>
        )}
        {conf && !confirmed && (
          <div style={{ fontSize: 12, color: "#64748b" }}>
            Confirmation: {conf.status.replace("_", " ")}
            {" — "}buyer {conf.buyer_signed_at ? "✓" : "…"}, bank {conf.bank_signed_at ? "✓" : "…"}
            {links[inv.id] && (
              <div>
                <a href={links[inv.id].buyer} target="_blank" rel="noreferrer">buyer link</a>{" · "}
                <a href={links[inv.id].bank} target="_blank" rel="noreferrer">bank link</a>
              </div>
            )}
            <button onClick={() => refreshConfirmation(inv.id)}>Refresh</button>
          </div>
        )}
        {confirmed && <span style={{ color: "#16a34a", fontSize: 12 }}>Confirmed ✓</span>}
        <button
          disabled={!confirmed}
          title={confirmed ? "" : "Buyer + bank must confirm before financing"}
          onClick={() => {/* existing finance handler call */}}
        >
          Finance
        </button>
      </div>
    );
  })()}
```

> Adapt the existing finance `onClick` into the new gated button rather than
> duplicating it; if a finance button already exists in this row, replace its
> `disabled`/`title`/render with the gated version above. Load existing
> confirmations on mount by calling `refreshConfirmation(inv.id)` from the
> effect that already fetches invoices.

- [ ] **Step 4: Type-check and build**

Run: `cd frontend && npx tsc --noEmit && npm run build`
Expected: builds with no errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/tenant/screens/Invoices.tsx
git commit -m "feat(frontend): request confirmation + gate Finance until confirmed"
```

---

## Self-Review

**Spec coverage:**
- Data model `InvoiceConfirmation` → Task 1. ✓
- Confirmation document (+ assignment clause) → Task 2 (`build_document`). ✓
- Endpoints (operator open/status; counterparty get/sign) → Task 4. ✓
- On-chain XLS-70 anchor, best-effort, DB-authoritative → Task 2 (`_anchor_on_chain`). ✓
- The gate on `finance_invoice` (agent inherits) → Task 3. ✓
- Frontend fiat-only portal + operator gating → Tasks 6–8. ✓
- Seed `bank` wallet → Task 5. ✓
- Counterparty payloads carry no blockchain fields → enforced + tested in Task 4 (`test_counterparty_get_is_fiat_only`). ✓
- Optional `seed_confirmation_demo` command — **descoped** from the plan (YAGNI for a first cut; the operator can open + the two links can be clicked to demo). Noted here so it is a conscious omission, not a gap.

**Placeholder scan:** No TBD/TODO; every code step shows complete code. Task 8 Step 3 intentionally references "existing finance handler" because it adapts code already in the screen — the surrounding code is shown.

**Type consistency:** `InvoiceConfirmation.Status` values (`pending`/`partially_signed`/`confirmed`/`declined`/`expired`) are used consistently across model, gate, serializer, views, and the TS `ConfirmationStatus` union. `_ensure_confirmed`, `open_envelope`, `sign`, `_anchor_on_chain`, `build_document`, `ConfirmationError` names match across tasks. TS method names (`openConfirmation`, `getConfirmation`, `getConfirmDoc`, `signConfirmation`) match between Task 6 (definitions) and Tasks 7–8 (consumers).
