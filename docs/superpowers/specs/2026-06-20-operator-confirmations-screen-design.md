# Operator "Confirmations" screen — design

**Date:** 2026-06-20
**Status:** approved (brainstorm)

## Problem

The invoice-confirmation gate (PR #48) requires the US buyer and the buyer's bank
to co-sign a receivable-confirmation document before an advance can be originated.
Today the operator has no console view to monitor that step: confirmation data
exists only per-invoice (`GET /api/invoices/<id>/confirmation/`), there is no way
to list the envelopes currently awaiting signatures, and the signing links are
only returned when an envelope is opened (`POST`). The operator needs a single
to-do view of every invoice whose financing is blocked on a pending buyer/bank
signature.

## Goal

A dedicated **Confirmations** screen in the admin console (`AdminApp`) that lists
every **open** confirmation envelope (status `pending` or `partially_signed`) and,
per envelope, lets the operator:

- see the overall envelope status and each party's signing state (signed vs
  pending, signer name, timestamp);
- open the buyer's / bank's actual signing portal (`/confirm/<token>`) in a new
  tab — this is how the operator "sees the document" each party signs;
- copy the buyer link and the bank link.

Read-only monitoring. No opening / declining / re-issuing envelopes from this
screen (envelope creation already happens in the tenant Invoice Detail).

## Non-goals (YAGNI)

- Opening, declining, or re-issuing envelopes from this screen.
- Rendering the confirmation document text inline (the "open signer's view" link
  covers it).
- Real-time updates / polling — a manual **Refresh** matches the rest of the
  console.
- Showing confirmed / declined / expired envelopes (out of "open" scope; the
  existing per-invoice detail still shows terminal states).

## Backend

One new read-only list endpoint, plus a small refactor so signing-link
construction lives in one place.

### `GET /api/invoices/confirmations/`

New `@action(detail=False, url_path="confirmations")` on `InvoiceViewSet`.
Returns confirmations with `status in {pending, partially_signed}`, newest first.
Response is a JSON array; each item:

```json
{
  "invoice": {
    "id": 13,
    "reference": "INV-2026-0042",
    "debtor_name": "US buyer",
    "creditor_name": "MX exporter",
    "amount": "120000.00",
    "currency": "USD",
    "due_date": "2026-09-18",
    "status": "draft"
  },
  "confirmation": { /* InvoiceConfirmationSerializer: status, buyer_signer_name,
                       buyer_signed_at, bank_signer_name, bank_signed_at, ... */ },
  "buyer_link": "<FRONTEND_BASE>/confirm/<buyer_token>",
  "bank_link":  "<FRONTEND_BASE>/confirm/<bank_token>"
}
```

- The invoice sub-object reuses the existing `InvoiceSerializer` (the same
  serializer the `/api/invoices/` list/detail returns) — no new serializer, no
  new fields invented.
- Links are built exactly as the existing `POST .../confirmation/` branch does.
  That base-URL logic is factored into a small helper (e.g.
  `confirmation_links(conf, request) -> {"buyer_link", "bank_link"}`) reused by
  both the existing `confirmation_envelope` action and the new list, so they
  cannot drift.
- No document text is surfaced to the operator endpoint.
- Empty result is `[]` with `200`, never `404`.

No model changes, no migration.

## Frontend

### Routing / navigation

- Add `"confirmations"` to `RouteName` in `dashboard/routes.ts` and an entry in
  `ROUTE_META` (title "Confirmations", sub e.g. "Receivables awaiting buyer &
  bank sign-off").
- Add a `NAV` item in `dashboard/components/Sidebar.tsx` placed right after
  Pipeline — label "Confirmations", an appropriate icon (e.g. `FileSignature`),
  hint "Awaiting sign-off".
- Wire the new screen into `AdminApp`'s route switch.

### API client

- `dashboard/data/api.ts`: add `listOpenConfirmations()` returning the row shape
  above, plus a TypeScript type for it (reusing the existing `ConfirmationStatus`
  type for the `confirmation` field).

### Screen — `dashboard/screens/Confirmations.tsx`

- Header with a count of open envelopes and a manual **Refresh** button.
- A list of rows/cards, one per open envelope:
  - **Left:** invoice reference; buyer (debtor) → seller (creditor); amount +
    currency; due date; overall status pill (`Pending` / `Partially signed`).
  - **Right:** two signer blocks — **Buyer** and **Bank** — each showing
    `✓ signed by {name} · {date}` or `· pending`, with **Open signer's view**
    (opens `/confirm/<token>` in a new tab via the returned link) and **Copy
    link** buttons.
- States: loading spinner, empty state ("No confirmations awaiting signatures."),
  and an error message — matching `Pipeline.tsx` conventions.

## Data flow

1. Screen mounts → `listOpenConfirmations()` → `GET /api/invoices/confirmations/`.
2. Backend filters open envelopes, serializes each with its invoice + computed
   links, returns the array.
3. Screen renders rows. "Open signer's view" / "Copy link" use the per-row
   `buyer_link` / `bank_link`. "Refresh" re-fetches.

## Error handling

- Backend: open-only filter; `[]` when none; standard DRF error shape otherwise.
- Frontend: spinner while loading; empty state when `[]`; inline error banner on
  failure (same pattern as Pipeline).

## Testing

- **Backend** (extend `apps/invoices/tests_confirmation.py`):
  - open an envelope on an invoice → it appears in
    `GET /api/invoices/confirmations/` with both `buyer_link` and `bank_link`;
  - sign one party → still listed as `partially_signed`;
  - sign both → drops off the list (no longer open);
  - declined / expired envelopes are excluded;
  - empty DB → `[]` with `200`.
- **Frontend:** `npm run build` (type-check) must pass.

## Affected files

- `backend/apps/invoices/views.py` — new `confirmations` action + link helper.
- `backend/apps/invoices/tests_confirmation.py` — new cases.
- `frontend/src/dashboard/routes.ts` — route + meta.
- `frontend/src/dashboard/components/Sidebar.tsx` — nav item.
- `frontend/src/dashboard/AdminApp.tsx` — route switch.
- `frontend/src/dashboard/data/api.ts` — client method + type.
- `frontend/src/dashboard/screens/Confirmations.tsx` — new screen.
