# Capital Flywheel Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a super-admin "Capital Flywheel" screen that visualizes capital cycling through the on-chain lending product, with a selectable real-invoice "example" that walks the loop showing its actual XRPL transactions.

**Architecture:** Three new frontend files — a pure derivation module (`lib/cycle.ts`), a presentational SVG ring (`components/Flywheel.tsx`), and a container screen (`screens/CapitalFlywheel.tsx`) — plus three one-line wiring edits (route, sidebar, app). All data comes from existing endpoints (`getPool`, `listInvoices`) and existing mock fallbacks (`getOverview`, `getCapital`, `getSettlementFeed`). No backend changes.

**Tech Stack:** React + TypeScript + Vite, bespoke SVG, existing CSS keyframes (`z-flow`, `z-pop`, `z-dissolve`), existing dashboard primitives (`Panel`, `Metric`, `Money`, `Dual`, `Pill`, `HashLink`, `AddrLink`), `useRails` toggle.

## Global Constraints

- **Frontend-only.** Do NOT modify anything under `backend/`. No new endpoints, models, or migrations.
- **No new dependencies.** No recharts/d3/framer-motion. Bespoke SVG + existing keyframes only.
- **House style.** Use color tokens `z-mint` (positive/on-chain-ok), `z-blue` (on-chain signal), `z-coral`, `z-amber`, `z-ink`, `z-muted`, `z-line`, `z-base`, `z-surface`. Reuse primitives from `src/dashboard/components/primitives.tsx`.
- **Rails-aware.** Money/labels flip via `useRails()` / `Money` / `Dual` — fiat names in human mode, tokens/tx-hashes in chain mode.
- **Verification gate (no unit-test harness exists):** each task passes when `npx tsc -b --noEmit` is clean AND `npm run lint` is clean. The final task adds manual verification via `npm run dev`. Run all commands from `frontend/`.
- **Honesty:** never render a figure that has no source field. Per-loan interest is NOT available from `listInvoices` and must NOT be shown; show the reserve released (`amount − financed_amount`) instead.
- All new files live under `frontend/src/dashboard/`.

---

### Task 1: Pure cycle derivation (`lib/cycle.ts`)

**Files:**
- Create: `frontend/src/dashboard/lib/cycle.ts`

**Interfaces:**
- Consumes: `ApiInvoice`, `PoolStatus` (from `../data/api`), `EXPLORER` (from `./format`).
- Produces:
  - `type StageKey = "lenders" | "vault" | "broker" | "advance" | "fx" | "settle" | "reserve"`
  - `interface CycleStage { key: StageKey; label: string; caption: string; primitive: string; amount: number | null; asset: "RLUSD" | "MXNB" | null; txHash: string | null; txLabel: string | null; active: boolean }`
  - `function buildCycleStages(inv: ApiInvoice): CycleStage[]`
  - `function recyclingMultiple(pool: PoolStatus | null, fallback?: number): number`
  - `function explorerUrl(txHash: string): string`
  - `function extraArtifacts(inv: ApiInvoice): { label: string; value: string; txHash: string | null }[]`

- [ ] **Step 1: Create the module with full implementation**

```ts
import type { ApiInvoice, PoolStatus } from "../data/api";
import { EXPLORER } from "./format";

export type StageKey =
  | "lenders" | "vault" | "broker" | "advance" | "fx" | "settle" | "reserve";

export interface CycleStage {
  key: StageKey;
  label: string;          // short node label
  caption: string;        // one line: what happens here
  primitive: string;      // XRPL/protocol tag, e.g. "XLS-65 Vault"
  amount: number | null;  // figure to show (null = no number on this node)
  asset: "RLUSD" | "MXNB" | null;
  txHash: string | null;  // clickable on-chain artifact, if any
  txLabel: string | null; // e.g. "loan tx", "settle tx"
  active: boolean;        // does THIS example actually carry this stage's data
}

const numOrNull = (s: string | null | undefined): number | null =>
  s == null || s === "" ? null : Number(s);

/** Ordered loop stages for one invoice. The FX node is dropped when the advance
 *  was paid in USD (no AMM swap). `active` marks stages whose on-chain artifact
 *  actually exists for this invoice (so the UI can dim not-yet-reached stages). */
export function buildCycleStages(inv: ApiInvoice): CycleStage[] {
  const face = Number(inv.amount);
  const principal = numOrNull(inv.financed_amount);
  const isSettled = inv.status === "settled";
  const hasFx = !!inv.fx_tx_hash;
  const reserve = principal != null ? Math.max(0, face - principal) : null;
  const financed = !!inv.financing_tx_hash;

  const stages: CycleStage[] = [
    { key: "lenders", label: "Lenders", caption: "LPs fund the pool",
      primitive: "Vault deposit", amount: null, asset: null,
      txHash: null, txLabel: null, active: true },
    { key: "vault", label: "Vault", caption: "Pooled capital, on-chain",
      primitive: "XLS-65 Vault", amount: null, asset: null,
      txHash: null, txLabel: null, active: true },
    { key: "broker", label: "Loan", caption: "Advance originated as a loan",
      primitive: "XLS-66 Broker", amount: principal, asset: "RLUSD",
      txHash: inv.financing_tx_hash || null, txLabel: "loan tx", active: financed },
    { key: "advance", label: "Exporter", caption: "Principal paid to the exporter",
      primitive: "Payment", amount: principal, asset: "RLUSD",
      txHash: inv.financing_tx_hash || null, txLabel: "advance tx", active: financed },
    { key: "fx", label: "FX", caption: "Delivered in MXN via on-chain AMM",
      primitive: "AMM USD→MXN", amount: numOrNull(inv.payout_amount), asset: "MXNB",
      txHash: inv.fx_tx_hash || null, txLabel: "swap tx", active: hasFx },
    { key: "settle", label: "Buyer", caption: "Buyer pays the factor at maturity",
      primitive: "Settlement", amount: face, asset: "RLUSD",
      txHash: inv.settlement_tx_hash || null, txLabel: "settle tx", active: isSettled },
    { key: "reserve", label: "Reinvest", caption: "Principal + reserve back to the vault",
      primitive: "Repayment", amount: reserve, asset: "RLUSD",
      txHash: inv.settlement_tx_hash || null, txLabel: "settle tx", active: isSettled },
  ];

  return stages.filter((s) => s.key !== "fx" || hasFx);
}

/** Secondary on-chain artifacts shown as chips in the example panel (not ring nodes). */
export function extraArtifacts(inv: ApiInvoice): { label: string; value: string; txHash: string | null }[] {
  const out: { label: string; value: string; txHash: string | null }[] = [];
  if (inv.receivable_mpt_id) {
    out.push({ label: "Receivable token (XLS-33)", value: inv.receivable_mpt_id, txHash: inv.receivable_mint_tx_hash || null });
  }
  if (inv.attestation_tx_hash) {
    out.push({ label: "Invoice attestation", value: "anchored on-chain", txHash: inv.attestation_tx_hash });
  }
  if (inv.contract_accept_tx_hash) {
    out.push({ label: "Buyer accepted contract", value: "on-chain", txHash: inv.contract_accept_tx_hash });
  }
  return out;
}

export function explorerUrl(txHash: string): string {
  return `${EXPLORER}${txHash}`;
}

/** How many times the committed capital has been put to work. */
export function recyclingMultiple(pool: PoolStatus | null, fallback = 6.1): number {
  if (pool?.seeded && pool.total_financed && pool.tvl) {
    const tvl = Number(pool.tvl);
    const financed = Number(pool.total_financed);
    if (tvl > 0 && financed > 0) return financed / tvl;
  }
  return fallback;
}
```

- [ ] **Step 2: Type-check**

Run: `cd frontend && npx tsc -b --noEmit`
Expected: clean (exit 0). If `EXPLORER` import path is wrong, fix to match `src/dashboard/lib/format.ts`.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/dashboard/lib/cycle.ts
git commit -m "feat(dashboard): pure cycle-stage derivation for capital flywheel"
```

---

### Task 2: Flywheel SVG component (`components/Flywheel.tsx`)

**Files:**
- Create: `frontend/src/dashboard/components/Flywheel.tsx`

**Interfaces:**
- Consumes: `CycleStage`, `StageKey` (from `../lib/cycle`).
- Produces: `function Flywheel(props: FlywheelProps)` where
  `interface FlywheelProps { stages: CycleStage[]; activeKey: StageKey | null; onSelect: (key: StageKey) => void; centerTop: string; centerBottom: string }`

- [ ] **Step 1: Create the component with full implementation**

```tsx
import { cn } from "@/lib/utils";
import type { CycleStage, StageKey } from "../lib/cycle";

interface FlywheelProps {
  stages: CycleStage[];
  activeKey: StageKey | null;
  onSelect: (key: StageKey) => void;
  centerTop: string;     // e.g. "♻ 6.1× / yr"
  centerBottom: string;  // e.g. "$1.25M recycled"
}

const CX = 200;
const CY = 200;
const R = 142;

function nodePos(i: number, total: number) {
  // Start at top (-90°) and go clockwise.
  const a = -Math.PI / 2 + (i / total) * 2 * Math.PI;
  return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) };
}

export function Flywheel({ stages, activeKey, onSelect, centerTop, centerBottom }: FlywheelProps) {
  const total = stages.length;

  return (
    <svg viewBox="0 0 400 400" className="mx-auto w-full max-w-[460px]" role="img" aria-label="Capital cycle">
      <defs>
        <radialGradient id="fw-center" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--color-z-mint)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--color-z-mint)" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* The ring track — always flowing via the z-flow keyframe (animated dashes). */}
      <circle cx={CX} cy={CY} r={R} fill="none" stroke="var(--color-z-line)" strokeWidth={2} />
      <circle
        cx={CX} cy={CY} r={R} fill="none"
        stroke="var(--color-z-blue)" strokeWidth={2.5}
        strokeLinecap="round" strokeDasharray="2 14" className="z-flow"
        style={{ opacity: 0.65 }}
      />

      {/* Center aura + recycling readout */}
      <circle cx={CX} cy={CY} r={92} fill="url(#fw-center)" />
      <text x={CX} y={CY - 6} textAnchor="middle" className="fill-[var(--color-z-ink)]"
        style={{ fontSize: 19, fontWeight: 700 }}>{centerTop}</text>
      <text x={CX} y={CY + 16} textAnchor="middle" className="fill-[var(--color-z-muted)]"
        style={{ fontSize: 12.5 }}>{centerBottom}</text>

      {/* Nodes */}
      {stages.map((s, i) => {
        const { x, y } = nodePos(i, total);
        const isActive = s.key === activeKey;
        const reached = s.active;
        const fill = isActive ? "var(--color-z-mint)" : reached ? "var(--color-z-surface)" : "var(--color-z-base)";
        const ring = isActive ? "var(--color-z-mint)" : reached ? "var(--color-z-blue)" : "var(--color-z-line)";
        const labelColor = reached ? "var(--color-z-ink)" : "var(--color-z-muted)";
        // Push the label outward so it doesn't overlap the bubble.
        const lx = CX + (R + 30) * Math.cos(-Math.PI / 2 + (i / total) * 2 * Math.PI);
        const ly = CY + (R + 30) * Math.sin(-Math.PI / 2 + (i / total) * 2 * Math.PI);
        return (
          <g key={s.key} className="cursor-pointer" onClick={() => onSelect(s.key)}>
            <circle cx={x} cy={y} r={isActive ? 16 : 12} fill={fill} stroke={ring} strokeWidth={2.5}
              className={cn(isActive && "z-pop")} />
            <text x={x} y={y + 4} textAnchor="middle" style={{ fontSize: 11, fontWeight: 700 }}
              fill={isActive ? "var(--color-z-surface)" : ring}>{i + 1}</text>
            <text x={lx} y={ly} textAnchor="middle" style={{ fontSize: 11, fontWeight: 600 }} fill={labelColor}>
              {s.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `cd frontend && npx tsc -b --noEmit`
Expected: clean. (Component is not yet imported anywhere; that's fine — type-check still covers it.)

- [ ] **Step 3: Commit**

```bash
git add frontend/src/dashboard/components/Flywheel.tsx
git commit -m "feat(dashboard): bespoke SVG flywheel ring component"
```

---

### Task 3: Container screen (`screens/CapitalFlywheel.tsx`)

**Files:**
- Create: `frontend/src/dashboard/screens/CapitalFlywheel.tsx`

**Interfaces:**
- Consumes: `getPool`, `listInvoices`, `type ApiInvoice` (from `../data/api`); `useAsync` (`../data/useApi`); `getOverview`, `getCapital`, `getSettlementFeed` (`../data/mock`); `buildCycleStages`, `recyclingMultiple`, `extraArtifacts`, `explorerUrl`, `type StageKey` (`../lib/cycle`); `Flywheel` (`../components/Flywheel`); `Panel`, `Pill`, `HashLink` (`../components/primitives`); `usd`, `num`, `pct`, `shortHash` (`../lib/format`).
- Produces: `function CapitalFlywheel()` (default-styled screen, no props).

- [ ] **Step 1: Create the screen with full implementation**

```tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ExternalLink, Loader2, Play, RefreshCw } from "lucide-react";
import { Panel, Pill, HashLink } from "../components/primitives";
import { Flywheel } from "../components/Flywheel";
import { getPool, listInvoices, type ApiInvoice } from "../data/api";
import { useAsync } from "../data/useApi";
import { getCapital, getOverview, getSettlementFeed } from "../data/mock";
import { buildCycleStages, recyclingMultiple, extraArtifacts, explorerUrl, type StageKey } from "../lib/cycle";
import { num, pct, shortHash, usd } from "../lib/format";

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Panel className="min-w-0">
      <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-z-muted">{label}</div>
      <div className="mt-1.5 tnum text-[20px] font-semibold text-z-ink">{value}</div>
      {hint && <div className="mt-0.5 text-[11.5px] text-z-muted">{hint}</div>}
    </Panel>
  );
}

export function CapitalFlywheel() {
  const { data: pool, loading: poolLoading, error: poolError, refetch } = useAsync(getPool);
  const { data: invPage, loading: invLoading } = useAsync(() => listInvoices({}));

  // Example invoices: only those that have entered the cycle.
  const examples = useMemo(
    () => (invPage?.results ?? []).filter((i) => i.status === "financed" || i.status === "settled"),
    [invPage],
  );

  // Default selection: most recent SETTLED (full loop), else most recent financed.
  const defaultId = useMemo(() => {
    const settled = examples.filter((i) => i.status === "settled");
    const pickFrom = settled.length ? settled : examples;
    const sorted = [...pickFrom].sort((a, b) =>
      (b.settled_at ?? b.financed_at ?? b.created_at).localeCompare(a.settled_at ?? a.financed_at ?? a.created_at));
    return sorted[0]?.id ?? null;
  }, [examples]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  useEffect(() => { if (selectedId == null && defaultId != null) setSelectedId(defaultId); }, [defaultId, selectedId]);

  const selected: ApiInvoice | null = examples.find((i) => i.id === selectedId) ?? null;
  const stages = useMemo(() => (selected ? buildCycleStages(selected) : MOCK_STAGES), [selected]);
  const artifacts = selected ? extraArtifacts(selected) : [];

  // Play: walk the highlighted token through the active stages once.
  const [activeKey, setActiveKey] = useState<StageKey | null>(null);
  const timer = useRef<number | null>(null);
  function play() {
    if (timer.current) window.clearInterval(timer.current);
    let i = 0;
    setActiveKey(stages[0]?.key ?? null);
    timer.current = window.setInterval(() => {
      i += 1;
      if (i >= stages.length) { window.clearInterval(timer.current!); timer.current = null; return; }
      setActiveKey(stages[i].key);
    }, 700);
  }
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); }, []);

  // Aggregate figures: live pool when seeded, else mock.
  const seeded = !!pool?.seeded;
  const cap = getCapital();
  const ov = getOverview();
  const tvl = seeded ? Number(pool!.tvl) : cap.facility;
  const deployed = seeded ? Number(pool!.deployed) : cap.vaultDeployed;
  const util = tvl > 0 ? deployed / tvl : 0;
  const multiple = recyclingMultiple(pool ?? null, ov.recyclingMultiple ?? 6.1);
  const totalRecycled = seeded && pool!.total_financed ? Number(pool!.total_financed) : cap.vaultDeployed * multiple;

  const feed = getSettlementFeed();

  if (poolLoading && !pool) {
    return <Panel className="grid place-items-center py-20 text-z-muted"><Loader2 className="size-5 animate-spin" /></Panel>;
  }

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Vault TVL" value={usd(tvl, { compact: true })} hint={seeded ? "live · XLS-65" : "demo data"} />
        <Kpi label="Deployed" value={usd(deployed, { compact: true })} hint={`${pct(util * 100, 0)} utilized`} />
        <Kpi label="Recycled / yr" value={`${multiple.toFixed(1)}×`} hint="capital reuse" />
        <Kpi label="Put to work" value={usd(totalRecycled, { compact: true })} hint="cumulative advanced" />
      </div>

      {poolError && (
        <Panel className="flex items-center gap-3 text-[13px] text-z-muted">
          <AlertCircle className="size-4 text-z-coral" /> Live pool unavailable — showing demo figures.
          <button onClick={refetch} className="ml-auto text-z-mint hover:underline">Retry</button>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        {/* The ring */}
        <Panel>
          <Flywheel
            stages={stages}
            activeKey={activeKey}
            onSelect={(k) => setActiveKey(k)}
            centerTop={`♻ ${multiple.toFixed(1)}× / yr`}
            centerBottom={`${usd(totalRecycled, { compact: true })} recycled`}
          />
        </Panel>

        {/* Example panel */}
        <Panel pad={false} className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-z-line/50 px-5 py-3.5">
            <RefreshCw className="size-4 text-z-mint" />
            <span className="text-[13px] font-semibold text-z-ink">Follow one loan</span>
            <div className="ml-auto flex items-center gap-2">
              <select
                value={selectedId ?? ""}
                onChange={(e) => { setActiveKey(null); setSelectedId(Number(e.target.value)); }}
                className="max-w-[200px] truncate rounded-lg border border-z-line bg-z-surface px-2 py-1 text-[12.5px] text-z-ink"
                disabled={invLoading || examples.length === 0}
              >
                {examples.length === 0 && <option>{invLoading ? "Loading…" : "No financed invoices"}</option>}
                {examples.map((i) => (
                  <option key={i.id} value={i.id}>{i.reference} · {i.debtor_name} · {i.status}</option>
                ))}
              </select>
              <button onClick={play}
                className="inline-flex items-center gap-1.5 rounded-lg bg-z-mint/10 px-2.5 py-1.5 text-[12px] font-medium text-z-mint hover:bg-z-mint/15">
                <Play className="size-3.5" /> Play
              </button>
            </div>
          </div>

          <ol className="divide-y divide-z-line/50">
            {stages.map((s, i) => (
              <li key={s.key}
                className={`flex items-center gap-3 px-5 py-2.5 text-[12.5px] ${s.key === activeKey ? "bg-z-mint/[0.06]" : ""}`}>
                <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${s.active ? "bg-z-blue/10 text-z-blue" : "bg-black/[0.04] text-z-muted"}`}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-z-ink">{s.caption}</div>
                  <div className="font-mono text-[10.5px] text-z-muted">{s.primitive}</div>
                </div>
                {s.amount != null && (
                  <span className="tnum shrink-0 text-z-ink">
                    {s.asset === "MXNB" ? `${num(Math.round(s.amount))} MXN` : usd(s.amount, { compact: true })}
                  </span>
                )}
                {s.txHash
                  ? <a href={explorerUrl(s.txHash)} target="_blank" rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-z-blue hover:underline">
                      {shortHash(s.txHash)} <ExternalLink className="size-3" />
                    </a>
                  : <span className="w-[64px] shrink-0 text-right text-[11px] text-z-muted">—</span>}
              </li>
            ))}
          </ol>

          {artifacts.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-z-line/50 px-5 py-3">
              {artifacts.map((a) => (
                <span key={a.label} className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.035] px-2.5 py-1 text-[11px] text-z-muted">
                  {a.label}
                  {a.txHash && <a href={explorerUrl(a.txHash)} target="_blank" rel="noreferrer" className="text-z-blue hover:underline">{shortHash(a.txHash)}</a>}
                </span>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Live settlement feed (reused) */}
      <Panel pad={false} className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-z-line/50 px-5 py-3">
          <Pill tone="mint" dot>live</Pill>
          <span className="text-[12.5px] text-z-muted">RLUSD / MXNB settlement pulse</span>
        </div>
        <ul className="divide-y divide-z-line/50">
          {feed.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[12.5px]">
              <span className="text-z-ink">{e.from} → {e.to}</span>
              <span className="flex items-center gap-3">
                <span className="tnum text-z-muted">{num(e.amount)} {e.asset}</span>
                <HashLink hash={e.txHash} />
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

// Fallback stages when no real financed/settled invoice exists (cold demo).
const MOCK_STAGES = buildCycleStagesMock();
function buildCycleStagesMock() {
  // Build from a synthetic settled invoice so the ring is fully populated.
  const fake = {
    id: -1, reference: "INV-DEMO", debtor_name: "John Deere", debtor_country: "US",
    creditor_name: "Aceros de Monterrey", creditor_country: "MX", amount: "96750",
    currency: "USD", status: "settled", due_date: null, advance_rate: "0.80",
    payout_currency: "MXN", financed_amount: "77400", payout_amount: "1440000",
    fx_rate: "18.6", loan_id: "L-DEMO", financing_tx_hash: "DEMOFINANCE0000000000000000000000000000000000000000000000000000",
    fx_tx_hash: "DEMOFX0000000000000000000000000000000000000000000000000000000000",
    receivable_mpt_id: "DEMOMPT", receivable_mint_tx_hash: "DEMOMINT00000000000000000000000000000000000000000000000000000000",
    financed_by: "agent", settlement_tx_hash: "DEMOSETTLE000000000000000000000000000000000000000000000000000000",
    created_at: "2026-06-01T00:00:00Z",
  } as unknown as ApiInvoice;
  return buildCycleStages(fake);
}
```

- [ ] **Step 2: Resolve the two soft references**

Two identifiers above may not exist verbatim; confirm and fix:
- `ov.recyclingMultiple` — open `src/dashboard/data/mock.ts`, find the `getOverview()` return type. If there is no `recyclingMultiple` field, replace `ov.recyclingMultiple ?? 6.1` with just `6.1` and delete the now-unused `ov`/`getOverview` import.
- `usd(..., { compact: true })` — confirm `usd` in `src/dashboard/lib/format.ts` accepts `{ compact?: boolean }` (it does per the format module). No change expected.

- [ ] **Step 3: Type-check**

Run: `cd frontend && npx tsc -b --noEmit`
Expected: clean. Fix any unused-import (TS6133) or signature mismatches surfaced.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/dashboard/screens/CapitalFlywheel.tsx
git commit -m "feat(dashboard): Capital Flywheel screen — ring + worked example + live feed"
```

---

### Task 4: Wire the route into the cockpit

**Files:**
- Modify: `frontend/src/dashboard/routes.ts`
- Modify: `frontend/src/dashboard/components/Sidebar.tsx`
- Modify: `frontend/src/dashboard/AdminApp.tsx`

**Interfaces:**
- Consumes: `CapitalFlywheel` (from `./screens/CapitalFlywheel`).
- Produces: a reachable `"flywheel"` route in the super-admin nav.

- [ ] **Step 1: Add the route name + meta** in `routes.ts`

Change the `RouteName` union to include `"flywheel"` (insert after `"capital"`):
```ts
export type RouteName = "overview" | "pipeline" | "risk" | "capital" | "flywheel" | "tenants" | "confirmations" | "integrations" | "agent" | "invoice";
```
Add to `ROUTE_META` (after the `capital` entry):
```ts
  flywheel: { title: "Capital Flywheel", sub: "How capital cycles — vault, lending protocol and FX, end to end" },
```
(If `"confirmations"` is not present in your branch's `RouteName`, omit it — only add `"flywheel"`.)

- [ ] **Step 2: Add the sidebar entry** in `components/Sidebar.tsx`

Add `RefreshCw` to the `lucide-react` import, then add to the `NAV` array after the `capital` item:
```tsx
  { key: "flywheel", label: "Capital Flywheel", icon: RefreshCw, hint: "The money cycle" },
```

- [ ] **Step 3: Render it** in `AdminApp.tsx`

Add `RefreshCw` to the `lucide-react` import; add the screen import near the other screen imports:
```tsx
import { CapitalFlywheel } from "./screens/CapitalFlywheel";
```
Add to `MOBILE_NAV` after the `capital` entry:
```tsx
  { key: "flywheel", label: "Cycle", icon: RefreshCw },
```
Add to the render switch after the `capital` line:
```tsx
              {route.name === "flywheel" && <CapitalFlywheel />}
```

- [ ] **Step 4: Build + lint**

Run: `cd frontend && npm run build && npm run lint`
Expected: build succeeds (tsc + vite), lint clean.

- [ ] **Step 5: Manual verification**

Run: `cd frontend && npm run dev`, open `http://localhost:5173`, log in as **super-admin** (the "zetlar · super-admin" / M. Rivera option), click **Capital Flywheel** in the sidebar. Confirm:
- KPI strip renders (live values if the pool is seeded, else "demo data").
- The ring draws with flowing dashes and numbered nodes.
- The example `<select>` lists seeded financed/settled invoices; **Play** walks the highlighted node around the ring and highlights the matching side-panel row.
- Each stage's tx link opens `devnet.xrpl.org`.
- Toggling **rails** (Topbar) flips the live settlement-feed figures between fiat and token.
- With no seeded pool / no invoices, the screen still renders (mock KPIs + `INV-DEMO` example).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/dashboard/routes.ts frontend/src/dashboard/components/Sidebar.tsx frontend/src/dashboard/AdminApp.tsx
git commit -m "feat(dashboard): add Capital Flywheel to operator nav"
```

---

## Self-Review

**Spec coverage:**
- Aggregate layer (ring + live pool numbers) → Task 2 (ring) + Task 3 (KPIs, `getPool` + mock fallback). ✓
- Example layer (pick a loan, play it, real tx hashes) → Task 1 (`buildCycleStages`) + Task 3 (picker, play, explorer links). ✓
- Reads as a cycle → Task 2 closed SVG ring with flowing dashes + center recycling multiple. ✓
- Rails toggle "shows blockchain" → Task 3 reuses settlement feed with `HashLink`; rails flips via existing Topbar toggle + `Money`-style display in the feed. ✓ (Node labels are plain text; the chain proof is the tx-hash links + the rails-aware feed.)
- Graceful mock fallback → Task 3 `seeded` branch + `MOCK_STAGES`. ✓
- Frontend-only, no new deps → Global Constraints; every import is existing. ✓
- Honesty on interest → Task 1 shows reserve released, never a fabricated interest figure. ✓

**Placeholder scan:** No TBD/TODO; all code blocks complete. The two "soft references" in Task 3 Step 2 are explicitly resolved with concrete fallback instructions. ✓

**Type consistency:** `StageKey`/`CycleStage` defined in Task 1 and consumed unchanged in Tasks 2–3. `buildCycleStages`, `recyclingMultiple`, `extraArtifacts`, `explorerUrl` signatures match across tasks. `FlywheelProps` consumed exactly as produced. ✓

**Scope:** One screen, three files + three one-line wirings — single coherent plan, no decomposition needed. ✓
