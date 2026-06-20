# Operator Confirmations Screen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only "Confirmations" screen to the operator (admin) console that lists every invoice whose buyer/bank confirmation envelope is still open, with per-party signing status and links.

**Architecture:** One new read-only DRF list endpoint (`GET /api/invoices/confirmations/`) returns open envelopes joined to their invoice plus computed signing links. A new React screen in `AdminApp` renders them; navigation via a new sidebar item. No model changes, no migration.

**Tech Stack:** Django 5 + DRF (backend), React + Vite + TypeScript (frontend), `lucide-react` icons, existing `Panel`/`Pill` primitives.

## Global Constraints

- All frontend→backend calls go through `frontend/src/dashboard/data/api.ts` (typed).
- Devnet/demo only; API permission is `AllowAny` (no auth scoping).
- "Open" = confirmation `status in {"pending", "partially_signed"}`.
- Signing links are built as `f"{settings.FRONTEND_BASE_URL}/confirm/{token}"` — the FRONTEND base, never the API host.
- Reuse existing `InvoiceSerializer` and `InvoiceConfirmationSerializer`; do not invent fields.
- Backend venv interpreter (this worktree has no local `.venv`): `/home/david/workspace/swisshacks/backend/.venv/bin/python`. Run tests from `backend/`.
- Frontend type-check: `npm run build` from `frontend/`.

---

### Task 1: Backend list endpoint for open confirmations

**Files:**
- Modify: `backend/apps/invoices/views.py` (add a `confirmation_links` helper + a `confirmations` list action on `InvoiceViewSet`; refactor the existing `confirmation_envelope` POST branch to use the helper)
- Test: `backend/apps/invoices/tests_confirmation.py` (append cases)

**Interfaces:**
- Consumes: `confirmation.open_envelope(invoice)`, `InvoiceConfirmation` model, `InvoiceSerializer`, `InvoiceConfirmationSerializer`, `django.conf.settings.FRONTEND_BASE_URL`.
- Produces: `GET /api/invoices/confirmations/` → JSON array; each item `{ "invoice": <InvoiceSerializer>, "confirmation": <InvoiceConfirmationSerializer>, "buyer_link": str, "bank_link": str }`. Module-level helper `confirmation_links(conf) -> dict` returning `{"buyer_link": str, "bank_link": str}`.

- [ ] **Step 1: Write the failing test**

Append to `backend/apps/invoices/tests_confirmation.py` (the file already imports `Invoice`, `InvoiceConfirmation`, `make_invoice`, `Decimal`, `mock`; add `from rest_framework.test import APIClient` at the top if not present):

```python
class OpenConfirmationsListTest(TestCase):
    def setUp(self):
        self.client = APIClient()

    def _open(self, ref):
        from apps.invoices import confirmation
        inv = make_invoice(reference=ref)
        return inv, confirmation.open_envelope(inv)

    def test_open_envelope_appears_with_both_links(self):
        inv, conf = self._open("INV-OPEN-1")
        resp = self.client.get("/api/invoices/confirmations/")
        self.assertEqual(resp.status_code, 200, resp.content)
        rows = resp.json()
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["invoice"]["reference"], "INV-OPEN-1")
        self.assertEqual(row["confirmation"]["status"], "pending")
        self.assertTrue(row["buyer_link"].endswith(f"/confirm/{conf.buyer_token}"))
        self.assertTrue(row["bank_link"].endswith(f"/confirm/{conf.bank_token}"))

    def test_partially_signed_still_listed(self):
        from apps.invoices import confirmation
        inv, conf = self._open("INV-OPEN-2")
        confirmation.sign(conf.buyer_token, "A Buyer")  # one party signs
        rows = self.client.get("/api/invoices/confirmations/").json()
        refs = [r["invoice"]["reference"] for r in rows]
        self.assertIn("INV-OPEN-2", refs)

    def test_fully_signed_drops_off(self):
        from apps.invoices import confirmation
        inv, conf = self._open("INV-OPEN-3")
        with mock.patch.object(confirmation, "_anchor_on_chain", lambda c: None):
            confirmation.sign(conf.buyer_token, "A Buyer")
            confirmation.sign(conf.bank_token, "A Bank")
        rows = self.client.get("/api/invoices/confirmations/").json()
        refs = [r["invoice"]["reference"] for r in rows]
        self.assertNotIn("INV-OPEN-3", refs)

    def test_empty_when_none_open(self):
        resp = self.client.get("/api/invoices/confirmations/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), [])
```

Fact (already verified): the default `InvoiceConfirmation.Mode` is `BUYER_AND_BANK`, so a fresh envelope requires both signers — the `INV-OPEN-2`/`INV-OPEN-3` tests are correct as written, no mode argument needed. `confirmation.sign(token, signer_name)` and `confirmation._anchor_on_chain(conf)` both exist with these signatures.

- [ ] **Step 2: Run tests to verify they fail**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.invoices.tests_confirmation.OpenConfirmationsListTest -v2` (from `backend/`)
Expected: FAIL — 404 on `/api/invoices/confirmations/` (action not defined).

- [ ] **Step 3: Add the link helper and list action**

In `backend/apps/invoices/views.py`, add a module-level helper near the top (after imports):

```python
def confirmation_links(conf) -> dict:
    """Buyer/bank signing links into the FRONTEND confirm portal (never the API host)."""
    base = settings.FRONTEND_BASE_URL
    return {
        "buyer_link": f"{base}/confirm/{conf.buyer_token}",
        "bank_link": f"{base}/confirm/{conf.bank_token}",
    }
```

Refactor the existing POST branch of `confirmation_envelope` to reuse it — replace the inline `"buyer_link"`/`"bank_link"` dict entries with `**confirmation_links(conf)`:

```python
            return Response(
                {
                    "confirmation": InvoiceConfirmationSerializer(conf).data,
                    **confirmation_links(conf),
                },
                status=status.HTTP_201_CREATED,
            )
```

Add a new list action on `InvoiceViewSet` (alongside `confirmation_envelope`):

```python
    @action(detail=False, url_path="confirmations")
    def confirmations(self, request):
        """All open confirmation envelopes (pending / partially signed), newest first."""
        from .models import InvoiceConfirmation

        open_states = [
            InvoiceConfirmation.Status.PENDING,
            InvoiceConfirmation.Status.PARTIALLY_SIGNED,
        ]
        confs = (
            InvoiceConfirmation.objects.filter(status__in=open_states)
            .select_related("invoice")
            .order_by("-created_at")
        )
        rows = [
            {
                "invoice": InvoiceSerializer(c.invoice).data,
                "confirmation": InvoiceConfirmationSerializer(c).data,
                **confirmation_links(c),
            }
            for c in confs
        ]
        return Response(rows)
```

Fact (already verified): `views.py` already has `from django.conf import settings` and `from .serializers import InvoiceConfirmationSerializer, InvoiceSerializer` — no new imports needed.

- [ ] **Step 4: Run tests to verify they pass**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.invoices.tests_confirmation -v1` (from `backend/`)
Expected: PASS (all confirmation tests, including the 4 new ones).

- [ ] **Step 5: Run the full invoices suite (no regressions)**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.invoices -v1`
Expected: PASS (all green).

- [ ] **Step 6: Commit**

```bash
git add backend/apps/invoices/views.py backend/apps/invoices/tests_confirmation.py
git commit -m "feat(invoices): list open confirmation envelopes for the operator"
```

---

### Task 2: Frontend API client method + type

**Files:**
- Modify: `frontend/src/dashboard/data/api.ts` (add type + function; near the existing `openConfirmation`/`getConfirmation`)

**Interfaces:**
- Consumes: existing `req<T>` helper, existing `ConfirmationStatus` interface, existing `ApiInvoice` interface (the invoice row type used elsewhere in this file).
- Produces: `interface OpenConfirmationRow { invoice: ApiInvoice; confirmation: ConfirmationStatus; buyer_link: string; bank_link: string; }` and `listOpenConfirmations(): Promise<OpenConfirmationRow[]>`.

- [ ] **Step 1: Add the type and function**

In `frontend/src/dashboard/data/api.ts`, after the existing `getConfirmation` function, add:

```typescript
export interface OpenConfirmationRow {
  invoice: ApiInvoice;
  confirmation: ConfirmationStatus;
  buyer_link: string;
  bank_link: string;
}

/** All open confirmation envelopes (pending / partially signed) for the operator. */
export function listOpenConfirmations(): Promise<OpenConfirmationRow[]> {
  return req<OpenConfirmationRow[]>("/invoices/confirmations/");
}
```

Fact (already verified): `ApiInvoice` is the exported invoice interface in this file, with `id: number`, `reference`, `debtor_name`, `creditor_name`, `amount: string`, `currency`, `due_date: string | null` — all fields the screen reads in Task 3.

- [ ] **Step 2: Type-check**

Run: `npm run build` (from `frontend/`)
Expected: PASS (no TS errors). The new export is unused until Task 3 — that is fine, TS does not error on unused exports.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/dashboard/data/api.ts
git commit -m "feat(frontend): API client for open confirmations list"
```

---

### Task 3: The Confirmations screen component

**Files:**
- Create: `frontend/src/dashboard/screens/Confirmations.tsx`

**Interfaces:**
- Consumes: `listOpenConfirmations`, `OpenConfirmationRow` from `../data/api`; `Panel`, `Pill` from `../components/primitives`; `usd` from `../lib/format`; icons from `lucide-react`.
- Produces: `export function Confirmations()` — a self-contained screen, no props.

- [ ] **Step 1: Write the screen**

Create `frontend/src/dashboard/screens/Confirmations.tsx`:

```tsx
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, ExternalLink, Link2, Loader2, RefreshCw } from "lucide-react";
import { Panel, Pill } from "../components/primitives";
import { usd } from "../lib/format";
import { listOpenConfirmations, type OpenConfirmationRow } from "../data/api";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  partially_signed: "Partially signed",
};

function SignerBlock({
  role,
  name,
  signedAt,
  link,
}: {
  role: string;
  name: string;
  signedAt: string | null;
  link: string;
}) {
  const copy = () => navigator.clipboard?.writeText(link);
  return (
    <div className="rounded-lg bg-black/[0.025] px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold text-z-ink">{role}</span>
        {signedAt ? (
          <span className="inline-flex items-center gap-1 text-[11.5px] text-z-mint">
            <Check className="size-3.5" /> signed
          </span>
        ) : (
          <span className="text-[11.5px] text-z-muted">· pending</span>
        )}
      </div>
      <div className="mt-1 text-[11.5px] text-z-muted">
        {signedAt ? `${name || "—"} · ${new Date(signedAt).toLocaleDateString()}` : "Awaiting signature"}
      </div>
      <div className="mt-2 flex gap-2">
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-z-blue ring-1 ring-z-blue/30 hover:bg-z-blue/10"
        >
          <ExternalLink className="size-3" /> Open signer's view
        </a>
        <button
          onClick={copy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-z-muted ring-1 ring-black/10 hover:bg-black/[0.04]"
        >
          <Link2 className="size-3" /> Copy link
        </button>
      </div>
    </div>
  );
}

export function Confirmations() {
  const [rows, setRows] = useState<OpenConfirmationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await listOpenConfirmations());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load confirmations");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-[13px] text-z-muted">
          {rows ? `${rows.length} awaiting buyer & bank sign-off` : "—"}
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] text-z-muted ring-1 ring-black/10 hover:bg-black/[0.04] disabled:opacity-50"
        >
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Refresh
        </button>
      </div>

      {error && (
        <Panel className="flex items-center gap-2 py-4 text-z-coral">
          <AlertCircle className="size-4" /> {error}
        </Panel>
      )}

      {!error && rows === null && (
        <Panel className="flex items-center justify-center gap-2 py-16 text-z-muted">
          <Loader2 className="size-4 animate-spin" /> Loading confirmations…
        </Panel>
      )}

      {!error && rows && rows.length === 0 && (
        <Panel className="py-16 text-center text-z-muted">No confirmations awaiting signatures.</Panel>
      )}

      {!error &&
        rows &&
        rows.map((r) => (
          <Panel key={r.invoice.id} className="space-y-3 p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[14px] font-semibold text-z-ink">{r.invoice.reference}</div>
                <div className="mt-0.5 text-[12.5px] text-z-muted">
                  {r.invoice.debtor_name} → {r.invoice.creditor_name}
                </div>
                <div className="mt-0.5 text-[12.5px] text-z-muted">
                  {usd(Number(r.invoice.amount))} {r.invoice.currency}
                  {r.invoice.due_date ? ` · due ${r.invoice.due_date}` : ""}
                </div>
              </div>
              <Pill tone={r.confirmation.status === "partially_signed" ? "amber" : "muted"}>
                {STATUS_LABEL[r.confirmation.status] ?? r.confirmation.status}
              </Pill>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SignerBlock
                role="Buyer"
                name={r.confirmation.buyer_signer_name}
                signedAt={r.confirmation.buyer_signed_at}
                link={r.buyer_link}
              />
              <SignerBlock
                role="Bank"
                name={r.confirmation.bank_signer_name}
                signedAt={r.confirmation.bank_signed_at}
                link={r.bank_link}
              />
            </div>
          </Panel>
        ))}
    </div>
  );
}
```

If `usd` requires whole numbers vs cents, the default call is fine (`usd(Number(...))`). If `ApiInvoice.amount` is already a number (not string), `Number(...)` is a harmless no-op.

- [ ] **Step 2: Type-check**

Run: `npm run build` (from `frontend/`)
Expected: PASS. (Screen still unmounted until Task 4; an unused-import error is possible only if something is imported but unused — verify all imports are used.)

- [ ] **Step 3: Commit**

```bash
git add frontend/src/dashboard/screens/Confirmations.tsx
git commit -m "feat(frontend): operator confirmations screen component"
```

---

### Task 4: Wire route, sidebar nav, and AdminApp

**Files:**
- Modify: `frontend/src/dashboard/routes.ts` (add `"confirmations"` to `RouteName` + `ROUTE_META`)
- Modify: `frontend/src/dashboard/components/Sidebar.tsx` (add NAV item)
- Modify: `frontend/src/dashboard/AdminApp.tsx` (import + render the screen)

**Interfaces:**
- Consumes: `Confirmations` from `./screens/Confirmations`; `RouteName` union from `./routes`.
- Produces: a reachable `confirmations` route rendered in `AdminApp`.

- [ ] **Step 1: Add the route name + meta**

In `frontend/src/dashboard/routes.ts`, add `"confirmations"` to the `RouteName` union:

```typescript
export type RouteName = "overview" | "pipeline" | "confirmations" | "risk" | "capital" | "tenants" | "integrations" | "agent" | "invoice";
```

And add to `ROUTE_META`:

```typescript
  confirmations: { title: "Confirmations", sub: "Receivables awaiting buyer & bank sign-off" },
```

- [ ] **Step 2: Add the sidebar nav item**

In `frontend/src/dashboard/components/Sidebar.tsx`, add `FileSignature` to the `lucide-react` import, and insert a NAV entry right after the `pipeline` entry:

```typescript
  { key: "confirmations", label: "Confirmations", icon: FileSignature, hint: "Awaiting sign-off" },
```

(Updated import line example: `import { Bot, Building2, FileSignature, Landmark, LayoutDashboard, LogOut, Plug, ShieldAlert, Workflow } from "lucide-react";`)

- [ ] **Step 3: Render the screen in AdminApp**

In `frontend/src/dashboard/AdminApp.tsx`, add the import near the other screen imports:

```typescript
import { Confirmations } from "./screens/Confirmations";
```

And add a render line in the route switch, right after the `pipeline` line:

```tsx
              {route.name === "confirmations" && <Confirmations />}
```

- [ ] **Step 4: Type-check / build**

Run: `npm run build` (from `frontend/`)
Expected: PASS — no TS errors, no unused-symbol errors (the screen and route are now used).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/dashboard/routes.ts frontend/src/dashboard/components/Sidebar.tsx frontend/src/dashboard/AdminApp.tsx
git commit -m "feat(frontend): add Confirmations to admin nav + routing"
```

---

### Task 5: Manual verification

**Files:** none (verification only)

- [ ] **Step 1: Run backend + frontend, click through**

Start backend (`manage.py runserver`) and frontend (`npm run dev`). In the operator console:
1. Open an invoice that is APPROVE+fundable in the tenant view → click "Request confirmation" (creates an envelope).
2. Switch to the operator console → click **Confirmations** in the sidebar.
3. Confirm the invoice appears with Buyer/Bank blocks, both "pending".
4. Click **Open signer's view** for Buyer → the `/confirm/<token>` portal opens; sign as buyer.
5. Back on Confirmations → **Refresh** → Buyer shows "signed", status pill shows "Partially signed".
6. Sign as bank → Refresh → the row drops off the list (now confirmed).

Expected: behavior matches the spec. If anything is off, return to the relevant task.

- [ ] **Step 2: Final full backend test run**

Run: `/home/david/workspace/swisshacks/backend/.venv/bin/python manage.py test apps.invoices -v1`
Expected: PASS.
