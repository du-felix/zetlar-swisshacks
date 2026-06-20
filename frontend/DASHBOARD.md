# zetlar dashboard — multi-tenant, two roles, two design languages

A single React/Vite/Tailwind app (not Next.js — matching the deployed stack) that
serves **two completely different experiences** behind one login.

## Roles & routing

`src/auth/AuthContext.tsx` holds a mock session (`role`, `tenantId`) in React state —
**no localStorage**, cleared on logout. `src/App.tsx` routes on `effectiveView`:

| `effectiveView` | Rendered | Who |
| --- | --- | --- |
| `login` | `auth/Login.tsx` | not signed in |
| `admin` | `dashboard/AdminApp.tsx` | zetlar super-admin |
| `tenant` | `tenant/TenantApp.tsx` | an exporter company |

The **login** screen has a demo role-switcher so judges jump instantly between
"zetlar (super-admin)" and a tenant exporter. Super-admin can **"view as"** any
tenant (Tenants screen → impersonation) — that flips `effectiveView` to `tenant`
with an exit banner.

## Two design languages (intentional, token-driven — not copy-paste)

Both themes live as separate token sets in `src/index.css`; components reference one
or the other, so the two systems never bleed.

- **Cockpit (super-admin)** — `z-*` tokens. Dark near-black navy, mint/blue signal,
  tabular-mono money, glow + grid atmosphere, the "show the rails" toggle. A dense,
  powerful internal instrument. *This is us.*
- **Bank (tenant)** — `bank-*` tokens. Light, calm, white surfaces, restrained mint
  accent, no glow/neon. Modeled on Mercury / BBVA / Wise business banking. A
  treasurer at a Monterrey manufacturer must feel safe and oriented on day one.

**Why:** an internal power-tool and a customer-facing bank have opposite jobs —
density/control vs. clarity/trust. Same data, two deliberately different surfaces.

## Multi-tenant data model

`src/dashboard/data/types.ts` + `mock.ts`. Every record carries a `tenantId`;
getters enforce isolation:

```ts
getInvoices(tenantId?)      // tenant → only its rows; super-admin → all
getInvoice(id, tenantId?)   // returns undefined if the id isn't the tenant's (guard)
getTxns(tenantId)           // bank transactions, scoped
getTenant(id) / getTenants()
```

Seed: **4 tenant companies** (Aceros de Monterrey, Arneses Eléctricos del Bajío,
Sensores Tijuana, Componentes Automotrices Saltillo) and **15 invoices** spread
across them and across every status, $40k–$280k, 60-day terms, mixed insured/
uninsured, plus a disputed/cancelled edge case. It's a clean interface — swap the
mock getters for `apps/risk` + `apps/verification` API calls later.

## Tenant screens (bilingual EN/ES — defaults to ES, the real user)

`src/tenant/` · i18n in `i18n.tsx`. Home (balance, money-in-transit, get-paid-early
CTA, recent activity) · My Invoices (status + "Request early payment") · Get-paid-early
flow (pick → offer with advance %/fee/net/arrival → confirm) · Payments & Accounts
(virtual IBANs, transactions, CSV statement export — the RLUSD/MXNB rail is invisible
here) · Connected apps (connect your accounting tool to import CFDIs).

## Integration registry

`src/dashboard/data/mock.ts` → `INTEGRATIONS`. A config-driven list (new connectors
are data, not code) rendered by `dashboard/screens/Integrations.tsx` (super-admin,
grouped by category) and `tenant/screens/Connections.tsx` (tenant-connectable only).

| Connector | Category | Status |
| --- | --- | --- |
| Ripple · RLUSD, SAT · CFDI, CONTPAQi, Facturama | various | **connected** (sandbox/live data, mocked) |
| AMINA Bank, Bitso · MXNB, RUG, Allianz Trade | rails / verification / insurance | **sandbox** |
| Aspel SAE, QuickBooks MX | accounting | **available** |

Status is labelled per connector. **All connections are mocked** — the on-chain
settlement and IBAN/fiat layer are partner-provided integration points, shown as such.

## Notes
- Responsive, keyboard-operable, real form labels, `prefers-reduced-motion` respected.
- No real credentials or secrets. Mock auth only.
