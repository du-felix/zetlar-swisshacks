import { useEffect, useState } from "react";
import { AlertCircle, Check, Loader2, Plus, RefreshCw, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { Panel, Pill } from "../components/primitives";
import { UnderwritingReport } from "../components/UnderwritingReport";
import { CreateInvoice } from "../../tenant/components/CreateInvoice";
import { listInvoices, underwrite, getUnderwriting, financeInvoice, type ApiInvoice, type UnderwriteResult } from "../data/api";
import { useAsync } from "../data/useApi";
import { TENANTS } from "../data/mock";
import { usd } from "../lib/format";

const COLS = [
  { key: "draft", label: "Submitted", tone: "muted" as const },
  { key: "financed", label: "Advanced", tone: "mint" as const },
  { key: "settled", label: "Repaid", tone: "mint" as const },
  { key: "cancelled", label: "Cancelled", tone: "coral" as const },
];
const dot = { muted: "bg-z-muted", mint: "bg-z-mint", coral: "bg-z-coral" };

function Drawer({ inv, onClose, onChanged }: { inv: ApiInvoice; onClose: () => void; onChanged: () => void }) {
  const [report, setReport] = useState<UnderwriteResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [financing, setFinancing] = useState(false);
  const [financed, setFinanced] = useState<ApiInvoice | null>(null);

  // Load the saved assessment on open (computes on first read).
  useEffect(() => {
    let alive = true;
    setLoading(true); setErr(null);
    getUnderwriting(inv.id)
      .then((r) => { if (alive) setReport(r); })
      .catch((e) => { if (alive) setErr(e?.message ?? "Failed to load"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [inv.id]);

  const rerun = async () => {
    setRunning(true); setErr(null); setSaved(false);
    try { const r = await underwrite(inv.id); setReport(r); setSaved(true); onChanged(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Underwriting failed"); }
    finally { setRunning(false); }
  };
  const runFin = async () => {
    setFinancing(true); setErr(null);
    try { const r = await financeInvoice(inv.id); setFinanced(r); onChanged(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Financing failed"); }
    finally { setFinancing(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-z-ink/40" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-xl flex-col border-l border-z-line bg-z-base">
        <div className="flex items-start justify-between border-b border-z-line bg-z-surface px-5 py-4">
          <div>
            <div className="text-[16px] font-semibold text-z-ink">{inv.creditor_name}</div>
            <div className="text-[13px] text-z-muted">→ {inv.debtor_name} · <span className="font-mono">{inv.reference}</span></div>
          </div>
          <button onClick={onClose} className="text-z-muted hover:text-z-ink"><X className="size-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* invoice facts */}
          <div className="mb-3 grid grid-cols-3 gap-2 rounded-xl border border-z-line bg-z-panel px-4 py-3">
            <div><div className="text-[10.5px] text-z-muted">Amount</div><div className="tnum font-mono text-[14px] font-semibold text-z-ink">{usd(Number(inv.amount))}</div></div>
            <div><div className="text-[10.5px] text-z-muted">Status</div><div className="text-[14px] font-medium text-z-ink capitalize">{inv.status}</div></div>
            <div><div className="text-[10.5px] text-z-muted">Due</div><div className="text-[14px] font-medium text-z-ink">{inv.due_date ?? "—"}</div></div>
          </div>

          {err && <div className="mb-3 flex items-start gap-2 rounded-lg bg-z-coral/10 px-3 py-2 text-[12.5px] text-z-coral"><AlertCircle className="mt-0.5 size-4 shrink-0" />{err}</div>}
          {financed && <div className="mb-3 flex items-center gap-2 rounded-lg bg-z-mint/10 px-3 py-2.5 text-[13px] text-z-mint"><Check className="size-4" /> Advanced on-chain — {usd(Number(financed.financed_amount ?? 0))} released{financed.financing_tx_hash ? ` · tx ${financed.financing_tx_hash.slice(0, 10)}…` : ""}.</div>}

          {/* the report */}
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-z-muted"><Loader2 className="size-4 animate-spin" /> Loading assessment…</div>
          ) : report ? (
            <UnderwritingReport r={report} />
          ) : (
            <div className="py-16 text-center text-[13px] text-z-muted">No assessment yet.</div>
          )}
        </div>

        {/* sticky actions */}
        <div className="border-t border-z-line bg-z-surface px-5 py-3.5">
          {saved && <div className="mb-2 flex items-center gap-1.5 text-[11.5px] text-z-mint"><Check className="size-3.5" /> Saved — re-run to recompute anytime.</div>}
          <div className="flex gap-2">
            <button onClick={rerun} disabled={running || financing} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-z-line bg-z-panel py-2.5 text-[13px] font-medium text-z-ink transition-colors hover:bg-z-panel2 disabled:opacity-50">
              {running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} {report ? "Re-run underwriting" : "Run underwriting"}
            </button>
            {inv.status === "draft" && (
              <button onClick={runFin} disabled={financing || running} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-z-mint py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0c8d6e] disabled:opacity-50">
                {financing ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />} Finance on-chain
              </button>
            )}
          </div>
          <p className="mt-2 text-[11px] text-z-muted">Re-running saves a fresh assessment (verify → buyer-anchored assess). Financing originates the advance on XRPL Devnet.</p>
        </div>
      </div>
    </div>
  );
}

export function Pipeline() {
  const { data, loading, error, refetch } = useAsync(listInvoices);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<ApiInvoice | null>(null);
  const invoices = data ?? [];
  const total = invoices.filter((i) => ["draft", "financed"].includes(i.status)).reduce((s, i) => s + Number(i.amount), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Pill tone="mint" dot>{invoices.length} invoices</Pill>
          <span className="text-[13px] text-z-muted"><span className="tnum font-mono text-z-ink">{usd(total)}</span> active · live from the ledger</span>
        </div>
        <button onClick={() => setCreating(true)} className="flex items-center gap-2 rounded-xl bg-z-mint px-3.5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#0c8d6e]">
          <Plus className="size-4" /> New invoice
        </button>
      </div>

      {loading ? (
        <Panel className="flex items-center justify-center gap-2 py-16 text-z-muted"><Loader2 className="size-4 animate-spin" /> Loading invoices…</Panel>
      ) : error ? (
        <Panel className="flex flex-col items-center gap-3 py-14 text-center">
          <AlertCircle className="size-6 text-z-coral" />
          <p className="text-[14px] text-z-muted">Couldn't reach the API. {error}</p>
          <button onClick={refetch} className="rounded-lg border border-z-line px-3 py-1.5 text-[13px] text-z-ink hover:border-z-mint/40">Retry</button>
        </Panel>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {COLS.map((col) => {
            const items = invoices.filter((i) => i.status === col.key);
            return (
              <div key={col.key} className="flex flex-col">
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2"><span className={cn("size-2 rounded-full", dot[col.tone])} /><span className="text-[12.5px] font-semibold text-z-ink">{col.label}</span></div>
                  <span className="tnum font-mono text-[11px] text-z-muted">{items.length}</span>
                </div>
                <div className="flex flex-1 flex-col gap-2.5 rounded-2xl bg-black/[0.02] p-2">
                  {items.length === 0 ? (
                    <div className="grid h-20 place-items-center rounded-xl border border-dashed border-z-line text-[11px] text-z-muted">empty</div>
                  ) : items.map((inv) => (
                    <button key={inv.id} onClick={() => setDetail(inv)} className="z-card w-full rounded-xl p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-z-line2">
                      <div className="truncate text-[13.5px] font-semibold text-z-ink">{inv.creditor_name}</div>
                      <div className="truncate text-[11.5px] text-z-muted">→ {inv.debtor_name}</div>
                      <div className="mt-2.5 flex items-end justify-between border-t border-z-line pt-2.5">
                        <span className="tnum text-[16px] font-semibold text-z-ink">{usd(Number(inv.amount))}</span>
                        <span className="font-mono text-[10.5px] text-z-muted">{inv.reference}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {creating && <CreateInvoice creditorName={TENANTS[0].name} creditorOptions={TENANTS.map((t) => t.name)} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); refetch(); }} />}
      {detail && <Drawer inv={detail} onClose={() => setDetail(null)} onChanged={refetch} />}
    </div>
  );
}
