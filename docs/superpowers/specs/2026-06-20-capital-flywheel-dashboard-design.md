# Capital Flywheel Dashboard — Design

**Date:** 2026-06-20
**Surface:** super-admin operator cockpit (`frontend/src/dashboard`)
**Scope constraint:** **frontend-only.** No backend, model, migration, or endpoint changes. Every figure comes from endpoints that already exist.

## Problem

The operator cockpit shows capital state (Overview, Capital & Vault) but never tells the **story** that makes the product click for a hackathon audience: capital is *recycled* — lenders fund a vault, the vault advances against an invoice on-chain, the buyer pays at maturity, principal+yield returns to the vault, and it funds the next deal. We want one screen that shows this as a **cycle**, makes the XRPL/lending-protocol plumbing visible, and can drill into **one real loan** travelling the loop with its actual on-chain transactions.

## Goals

1. A single **"Capital Flywheel"** screen that reads, at a glance, as a money *cycle*.
2. An **aggregate layer** (the ring + live pool numbers) that is always animating.
3. An **example layer**: pick a real invoice and "play" it around the ring; each stage lights up with that loan's real amount + real `tx_hash` (click → Devnet explorer).
4. Lean on the existing **rails toggle** (`useRails`) so every label flips fiat ↔ on-chain — the strongest "this is blockchain" device, already built.
5. Graceful fallback to mock data when the pool isn't seeded (same pattern Overview/CapitalVault use), so the screen is never blank in a cold demo.

## Non-goals (YAGNI)

- No backend changes of any kind. No new endpoints, no websocket, no real-time push.
- No new charting/animation libraries — bespoke SVG + existing CSS keyframes (`z-flow`, `z-pop`, `z-dissolve`), house style.
- No precise "interest earned" figure that isn't in the payload (see Data, below) — we show what the ledger actually exposes.
- Not a replacement for Overview/Capital & Vault; it's an additive, narrative screen.

## The cycle (7 stages)

```
1. LENDERS deposit            → into the vault (RLUSD)
2. XLS-65 VAULT               holds pooled capital (TVL, utilization)
3. XLS-66 LOAN BROKER         originates the advance as a loan
4. EXPORTER advance           principal paid to the exporter wallet
5. AMM USD→MXN (optional)     advance delivered in MXN via on-chain FX
6. BUYER settles at maturity  buyer pays the factor (true-sale)
7. REPAY + reserve released   principal + holdback back to the vault → reinvest
```

The ring is drawn once; stage 5 (FX) is conditional per example (only when `fx_tx_hash` is present).

## Architecture

Three new frontend files + three one-line wiring edits. Nothing else.

| File | Responsibility | Depends on |
| ---- | -------------- | ---------- |
| `dashboard/lib/cycle.ts` | **Pure** derivation. `buildCycleStages(invoice) → Stage[]` and `recyclingMultiple(pool, fallback)`. No React, no I/O — unit-reasonable. | `ApiInvoice`, `PoolStatus`, `EXPLORER` |
| `dashboard/components/Flywheel.tsx` | **Presentational** SVG ring: nodes on a circle, arcs, flowing dots, a highlighted "example token" driven by an `activeStage` prop. No data fetching. | primitives, `cycle.ts` types, keyframes |
| `dashboard/screens/CapitalFlywheel.tsx` | **Container**: fetches `getPool()` + `listInvoices()`, owns example selection + play state, composes Flywheel + side panels. | `useAsync`, `getPool`, `listInvoices`, `Flywheel`, primitives |
| `dashboard/routes.ts` | add `"flywheel"` to `RouteName` + `ROUTE_META`. | — |
| `dashboard/components/Sidebar.tsx` | add nav entry (icon: `RefreshCw`/`Recycle`). | — |
| `dashboard/AdminApp.tsx` | import + render + mobile-nav entry. | — |

Boundaries: `cycle.ts` knows the *domain* (what stages a loan has, which tx hash each carries) but nothing about rendering. `Flywheel.tsx` knows the *geometry/animation* but nothing about fetching. `CapitalFlywheel.tsx` is the only stateful/async unit. This mirrors how `Confirmations.tsx` + `Confirmations` outbox were structured.

## Data sources (all already exist)

- **Ring aggregates** — `getPool()` (`data/api.ts`): `tvl`, `deployed`, `available`, `utilization_pct`, `lenders[]`, `fx.{pair,mid_price,trading_fee_pct}`, `total_financed`, `invoices_financed`, `invoices_settled`, `ids.{vault_account,mm_account,loan_broker_id,issuer}`, `seeded`.
- **Example loans** — `listInvoices({ status: "financed,settled" })` → `ApiInvoice[]`. Each example uses: `amount`, `financed_amount`, `payout_amount`, `payout_currency`, `fx_rate`, `advance_rate`, and the on-chain artifacts `financing_tx_hash`, `fx_tx_hash`, `receivable_mpt_id`/`receivable_mint_tx_hash`, `settlement_tx_hash`, plus `status`, `debtor_name`, `creditor_name`, `reference`, `financed_at`, `settled_at`.
- **Recycling multiple** — `Number(total_financed) / Number(tvl)` when seeded; else a mock constant (≈6.1×) consistent with Overview.
- **Explorer links** — `EXPLORER` + tx hash via existing `HashLink`; accounts via `AddrLink` + `chainMeta(pool)`.

### Stage → data mapping (per example)

| Stage | Amount shown | On-chain artifact (clickable) |
| ----- | ------------ | ----------------------------- |
| Vault → Broker | `financed_amount` | `financing_tx_hash` (XLS-66 loan origination) |
| Receivable token | — | `receivable_mint_tx_hash` / `receivable_mpt_id` (XLS-33) |
| Exporter advance | `financed_amount` (or `payout_amount`) | `financing_tx_hash` |
| AMM FX (if any) | `payout_amount` MXN @ `fx_rate` | `fx_tx_hash` (AMM swap) |
| Buyer settles | `amount` (face) | `settlement_tx_hash` |
| Reserve released | `amount − financed_amount` | `settlement_tx_hash` |

**Honesty note on "interest/yield":** `listInvoices` does not return the loan repayment figure (only the settle endpoint does). We therefore do **not** fabricate a per-loan interest number. The repayment stage shows the **reserve/holdback released** (`amount − financed_amount`, which *is* derivable) and the settlement tx. Aggregate yield stays where it already lives (Capital & Vault's net-spread waterfall).

## Interaction design

- **Example picker** — a `<select>` of `financed`/`settled` invoices, labelled `reference · debtor_name · status`. Default = most recent **settled** invoice (complete loop, all hashes present); if none settled, most recent financed; if none at all, a built-in mock example so the visual always works.
- **▶ Play** — click walks the highlighted token through the example's stages once (client-side timer advancing `activeStage`; ~700ms/stage). Each arc/node lights as it becomes active; the side panel row for that stage emphasises. Re-clickable. No auto-loop (controllable in a live demo).
- **Click a stage** (node or side-panel row) → opens its explorer link.
- **Rails toggle** (existing, in Topbar) — node/amount labels use `Money`/`Dual`/`ChainOnly`: fiat mode shows "John Deere · $96,750"; chain mode shows account/token/tx-hash. The aggregate dots always flow regardless.
- **Auto-refresh** — `getPool()` re-fetched on a gentle interval (existing `useTick`/poll pattern) so aggregates stay live; no manual refresh needed.

## Layout

```
┌ Capital Flywheel ─────────────────────────────────────────────┐
│  [ aggregate KPIs: TVL · deployed · utilization · recycling ] │
├───────────────────────────────┬───────────────────────────────┤
│                               │  EXAMPLE                       │
│      ◯ ── ◯ ── ◯               │  [ INV-DEMO-A2 · John Deere ▼] │
│     ╱           ╲   (SVG ring  │  ▶ Play                        │
│    ◯   ♻ 6.1×    ◯   + dots +  │  ① financed   $77,400  tx↗     │
│     ╲  $1.25M   ╱    example   │  ② FX → MXN   1.44M    tx↗     │
│      ◯ ── ◯ ── ◯     token)    │  ③ receivable token   mpt↗    │
│                               │  ④ settled    face    tx↗     │
│                               │  ⑤ reserve released   $…       │
├───────────────────────────────┴───────────────────────────────┤
│  Live settlement feed (existing SettlementEvent rows, tx↗)     │
└────────────────────────────────────────────────────────────────┘
```

Reuses `Panel`, `Metric`/`Money`/`Dual`, `Pill`, `HashLink`/`AddrLink`, `Eyebrow`, and the existing settlement-feed rows for the bottom strip.

## States

- **Loading** — `Loader2` spinner in a `Panel` (matches Confirmations/Overview).
- **Pool not seeded** — ring renders from mock aggregates (`getOverview`/`getCapital` mock), with a small "demo data" `Pill`; example layer uses real invoices if any, else the mock example.
- **No invoices** — example panel shows the built-in mock example; ring still animates.
- **Error** — `AlertCircle` + Retry (matches existing screens).

## Testing / verification

- `tsc -b` clean (no `any`, all imports used) — the bar the other dashboard screens meet.
- Manual: run the dev server, open the screen as super-admin, confirm (a) ring animates, (b) example picker lists real seeded invoices, (c) Play walks the stages, (d) tx links open Devnet explorer, (e) rails toggle flips labels, (f) cold/no-pool fallback renders.
- `lib/cycle.ts` is pure; if a vitest harness exists it gets a small unit test for `buildCycleStages` (financed-only vs settled vs FX/no-FX). If no harness, covered by type-check + manual.

## Risks

- **SVG ring legibility** at the dashboard's widths — mitigate with a fixed viewBox and responsive container; the ring is decorative-but-labelled, side panel carries the precise figures.
- **Cold demo** (unseeded pool / no invoices) — mitigated by the mock fallbacks above.
- **Frontend-only honesty** — the only figure we cannot source per-loan (interest) is deliberately not shown; everything rendered traces to a real field or a clearly-labelled mock.
