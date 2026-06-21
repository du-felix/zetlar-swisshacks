import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Panel, Pill } from "../components/primitives";
import { CreateInvoice } from "../../tenant/components/CreateInvoice";
import {
  listInvoices,
  getInvoiceStats,
  type ApiInvoice,
  type InvoiceQuery,
  type InvoiceStats,
  type Page,
} from "../data/api";
import { TENANTS } from "../data/mock";
import { usd } from "../lib/format";

const PAGE_SIZE = 50;

// Status → label + tone. "open" is the synthetic actionable set (draft + financed).
const FILTERS = [
  { key: "open", label: "Needs action", tone: "mint" as const },
  { key: "draft", label: "Submitted", tone: "muted" as const },
  { key: "financed", label: "Advanced", tone: "mint" as const },
  { key: "settled", label: "Repaid", tone: "blue" as const },
  { key: "cancelled", label: "Cancelled", tone: "coral" as const },
];
const STATUS_TONE: Record<string, "muted" | "mint" | "blue" | "coral"> = {
  draft: "muted",
  financed: "mint",
  settled: "blue",
  cancelled: "coral",
};
const STATUS_LABEL: Record<string, string> = {
  draft: "Submitted",
  financed: "Advanced",
  settled: "Repaid",
  cancelled: "Cancelled",
};
const dot = { muted: "bg-z-muted", mint: "bg-z-mint", blue: "bg-z-blue", coral: "bg-z-coral" };

function StatTile({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-z-line bg-z-panel px-4 py-3">
      <div className="text-[10.5px] uppercase tracking-wide text-z-muted">{label}</div>
      <div className={cn("tnum mt-0.5 font-mono text-[18px] font-semibold", accent ? "text-z-mint" : "text-z-ink")}>{value}</div>
    </div>
  );
}

export function Pipeline({ onOpen }: { onOpen: (inv: ApiInvoice) => void }) {
  const [filter, setFilter] = useState<string>("open");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<ApiInvoice> | null>(null);
  const [stats, setStats] = useState<InvoiceStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Debounce the search box — one fetch when typing settles, not per keystroke.
  useEffect(() => {
    const id = setTimeout(() => { setQ(qInput.trim()); setPage(1); }, 300);
    return () => clearTimeout(id);
  }, [qInput]);

  const query: InvoiceQuery = useMemo(() => {
    const base: InvoiceQuery = { page, q: q || undefined };
    if (filter === "open") base.queue = "open"; else base.status = filter;
    return base;
  }, [filter, q, page]);

  const load = useCallback(() => {
    setLoading(true); setError(null);
    // List honours the active filter; stats are global so the header always shows
    // the whole book regardless of what the queue beneath is filtered to.
    Promise.all([listInvoices(query), getInvoiceStats()])
      .then(([d, s]) => { setData(d); setStats(s); })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [query]);

  useEffect(() => { load(); }, [load]);

  const rows = data?.results ?? [];
  const count = data?.count ?? 0;
  const from = count === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, count);
  const countFor = (k: string) =>
    k === "open" ? stats?.open_count : stats?.by_status[k]?.count;

  return (
    <div className="space-y-4">
      {/* Aggregate-first header — DB-computed, scale-independent */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open exposure" value={stats ? usd(Number(stats.open_exposure), { compact: true }) : "—"} accent />
        <StatTile label="Needs action" value={stats ? String(stats.open_count) : "—"} />
        <StatTile label="Advanced" value={stats ? String(stats.by_status.financed?.count ?? 0) : "—"} />
        <StatTile label="Total invoices" value={stats ? String(stats.total) : "—"} />
      </div>

      {/* Filter chips + search + create */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          const n = countFor(f.key);
          return (
            <button
              key={f.key}
              onClick={() => { setFilter(f.key); setPage(1); }}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                active ? "border-z-mint/40 bg-z-mint/10 text-z-ink" : "border-z-line bg-z-surface text-z-muted hover:text-z-ink",
              )}
            >
              <span className={cn("size-1.5 rounded-full", dot[f.tone])} />
              {f.label}
              {n != null && <span className="tnum font-mono text-[11px] text-z-muted">{n}</span>}
            </button>
          );
        })}
        <div className="relative ml-auto">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-z-muted" />
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="Search reference, buyer, exporter…"
            className="w-64 rounded-lg border border-z-line bg-z-surface py-1.5 pl-8 pr-3 text-[12.5px] text-z-ink outline-none placeholder:text-z-muted focus:border-z-mint/40"
          />
        </div>
        <button onClick={() => setCreating(true)} className="flex items-center gap-2 rounded-xl bg-z-navy px-3.5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#0e1437]">
          <Plus className="size-4" /> New invoice
        </button>
      </div>

      {/* The queue */}
      {loading && !data ? (
        <Panel className="flex items-center justify-center gap-2 py-16 text-z-muted"><Loader2 className="size-4 animate-spin" /> Loading invoices…</Panel>
      ) : error ? (
        <Panel className="flex flex-col items-center gap-3 py-14 text-center">
          <AlertCircle className="size-6 text-z-coral" />
          <p className="text-[14px] text-z-muted">Couldn't reach the API. {error}</p>
          <button onClick={load} className="rounded-lg border border-z-line px-3 py-1.5 text-[13px] text-z-ink hover:border-z-mint/40">Retry</button>
        </Panel>
      ) : rows.length === 0 ? (
        <Panel className="py-16 text-center text-[13px] text-z-muted">
          {q ? `No invoices match “${q}”.` : "Nothing in this queue."}
        </Panel>
      ) : (
        <Panel className={cn("overflow-hidden p-0", loading && "opacity-60")}>
          <div className="divide-y divide-z-line">
            {rows.map((inv) => (
              <button key={inv.id} onClick={() => onOpen(inv)} className="group flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-black/[0.02]">
                <span className={cn("size-2 shrink-0 rounded-full", dot[STATUS_TONE[inv.status] ?? "muted"])} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold text-z-ink group-hover:text-z-mint">{inv.creditor_name}</div>
                  <div className="truncate text-[11.5px] text-z-muted">→ {inv.debtor_name} · <span className="font-mono">{inv.reference}</span></div>
                </div>
                <Pill tone={STATUS_TONE[inv.status] ?? "muted"}>
                  {STATUS_LABEL[inv.status] ?? inv.status}
                </Pill>
                <span className="tnum w-28 shrink-0 text-right font-mono text-[15px] font-semibold text-z-ink">{usd(Number(inv.amount))}</span>
                <ChevronRight className="size-4 shrink-0 text-z-muted/60 transition-colors group-hover:text-z-mint" />
              </button>
            ))}
          </div>
        </Panel>
      )}

      {/* Pagination footer */}
      {count > 0 && (
        <div className="flex items-center justify-between px-1 text-[12.5px] text-z-muted">
          <span className="tnum font-mono">Showing {from}–{to} of {count}</span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={!data?.previous}
              className="flex items-center gap-1 rounded-lg border border-z-line px-2.5 py-1.5 text-z-ink transition-colors hover:border-z-mint/40 disabled:opacity-40 disabled:hover:border-z-line"
            >
              <ChevronLeft className="size-4" /> Prev
            </button>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={!data?.next}
              className="flex items-center gap-1 rounded-lg border border-z-line px-2.5 py-1.5 text-z-ink transition-colors hover:border-z-mint/40 disabled:opacity-40 disabled:hover:border-z-line"
            >
              Next <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}

      {creating && <CreateInvoice creditorName={TENANTS[0].name} creditorOptions={TENANTS.map((t) => t.name)} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />}
    </div>
  );
}
