# Dashboard gap analysis — operator console

> What the **zetlar/Float** admin + superadmin dashboard needs, drawn from two
> mature internal consoles: **campone** (multi-tenant SaaS superadmin portal) and
> **casanext** (CRM with strong entity-360 / pipeline UX). Comparison only — no
> code was changed in those projects.

## Where we stand

Our cockpit (`frontend/src/dashboard/`) is the most polished of the three, and our
*deal* drill-down is genuinely ahead: `InvoiceDetail.tsx` (TrustMeter, buyer-anchored
risk breakdown, on-chain trail) beats anything in campone/casanext for a single
financed invoice. Our display primitives are excellent — `Panel`, `Pill`,
rails-aware `Money`, animated `Metric`, and the `Donut` / `LossCurve` /
`RecyclingLoop` charts.

The gap is **operator plumbing**, not aesthetics. We are 6 mostly read-only screens
on mock data; both reference apps are working multi-user consoles.

> **Stack note:** campone and casanext are both **shadcn/ui + TanStack Query +
> Recharts + lucide**. We are a custom `z-` Tailwind system. So everything below is
> a **pattern to port, rebuilt in our primitives** — not a copy-paste of their
> components.

---

## Superadmin (platform operator = us) — ranked gaps

| # | What we need | Best reference | Why it matters for a lender |
|---|---|---|---|
| 1 | **Tenant 360 detail page** (we only have the flat `Tenants.tsx` table) | casanext `ContactDetail.tsx` / `PropertyDetail.tsx` — canonical 2/3 tabs + 1/3 sidebar | One exporter's profile, RFC/KYC, exposure, invoice history, IBANs, connected apps, notes, assigned operator. The #1 missing screen. |
| 2 | **Audit log / activity timeline** | campone (login history **+ IP**, tenant "Änderungshistorie"); casanext per-record Activity tab | Compliance-critical: who approved/financed what, when. We have *zero* audit. Our on-chain trail is the seed of this pattern. |
| 3 | **User & role management (RBAC)** | campone `UserListPage.jsx` (role, active toggle, password reset, last login) | We hardcode "M. Rivera · super-admin". Multiple operators need roles + a maker/checker split. |
| 4 | **Wire global search + ⌘K palette** | campone `GlobalSearch` (debounced, grouped); casanext `CommandPalette.tsx` (Search + Create + Recent) | Our Topbar search box exists but is **dead**. ⌘K is the cheapest high-value add. |
| 5 | **Work queue + notifications** | campone announcements banner + bell; casanext `NotificationsBell` | "5 deals awaiting underwriting", SLA / maturity alerts. We have no "what needs me now". |
| 6 | **Impersonation guardrails** | campone `ReadOnlyBanner` + `ImpersonatePage` ("back to tenant view") | We have "View as" but no read-only banner or clean exit — risky without it. |
| 7 | **Bulk actions + filters/sort/pagination + CSV export** | campone `BookingsPage` (tabs, filter panel, bulk select, URL-persisted); casanext list pages | Pipeline/Tenants have no filtering, sorting, bulk approve/decline, or export. |
| 8 | **Settings hub** | casanext `Settings.tsx` (11 tabs); campone `TenantDetailPage` | Policy thresholds (concentration caps, advance-rate floor), integration keys, team, security — none today. |
| 9 | **Per-tenant entitlements / feature flags** | campone `TenantDetailPage` flag grids | Gate connectors / modules per exporter as you onboard tiers. |

---

## Admin / tenant (exporter view — `frontend/src/tenant/`)

The tenant app (Home, Invoices, Financing, Payments, Connections) is younger. By
analogy to casanext:

- **Buyer / counterparty 360** — exporters want to see their buyers' confirmation
  and payment behavior.
- **Per-invoice activity timeline** — "submitted → advanced → repaid", visible to
  the exporter (reuse the audit primitive from #2).
- **Notifications** — "offer ready", "buyer paid", "advance landed".
- **Document area** — download CFDI XML, contract, receipts (a fintech-specific
  need neither reference app fully covers).
- **Action items / tasks** — "confirm buyer", "connect Facturama to unlock
  financing" (casanext `TasksList` priority pattern).
- **Settings** — org profile, manage connections / IBANs, invite teammates.

---

## The real foundation gap (cross-cutting)

We have great *display* primitives but **no interactive data primitives**. Both
reference apps lean on a shared set we lack: **DataTable** (sortable / filterable /
paginated / bulk-select), **Tabs**, **Dialog/Sheet** forms, **Command palette**,
**Toasts**, **Skeletons**, **EmptyState**, **ActivityTimeline**, **NotificationBell**,
**FilterBar** (+ dark-mode theming in casanext). Most of the table above is
unbuildable until ~4 of these exist in the `z-` system.

---

## Recommended first slice (highest leverage)

1. **Interactive primitive layer** in our `z-` system: `DataTable` + `Tabs` +
   `Dialog` + `Toast` + `Command`. Everything else rides on these.
2. **Tenant 360 page** (casanext detail layout) — biggest visible win, and it gives
   the audit timeline a home. Wire to `getTenant(id)` + `getInvoices(tenantId)`.
3. **Audit log + activity timeline** — compliance table-stakes; our on-chain trail
   is the seed.
4. **Wire search → ⌘K command palette** — cheap, high daily value, the box already
   exists.

---

## Source map (for follow-up reading)

| Pattern | campone | casanext |
|---|---|---|
| Superadmin shell + global search | `pages/superadmin/SuperAdminLayout.jsx` | `components/layout/AppLayout.tsx`, `CommandPalette.tsx` |
| Entity 360 detail | `TenantDetailPage.jsx` | `ContactDetail.tsx`, `PropertyDetail.tsx` |
| Pipeline / kanban | `BookingsPage.jsx` (tabs + filters) | `LeadsKanban.tsx` (drag-drop, stage totals) |
| RBAC / users | `UserListPage.jsx` | `Settings.tsx` → TeamTab |
| Audit / activity | user login history + tenant change history | per-record Activity tab |
| Notifications | announcements banner + `NotificationBell` | `TopBar.tsx` `NotificationsBell` |
| Bulk actions / export | `BookingsPage.jsx`, `TenantListPage.jsx` (CSV) | `PropertiesList.tsx`, `ContactsList.tsx` |
| Settings hub | `TenantDetailPage.jsx` (feature flags) | `Settings.tsx` (11 tabs) |

_Generated from a read-only exploration of campone and casanext; our dashboard
inventory is from `frontend/src/dashboard/`._
