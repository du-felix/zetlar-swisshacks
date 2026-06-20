import { useState } from "react";
import { AlertCircle, Check, Loader2, Plus, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { Panel, Pill } from "../components/primitives";
import { CreateInvoice } from "../../tenant/components/CreateInvoice";
import { listInvoices, underwrite, financeInvoice, type ApiInvoice, type UnderwriteResult } from "../data/api";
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
  const [uw, setUw] = useState<UnderwriteResult | null>(null);
  const [busy, setBusy] = useState<"uw" | "fin" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [financed, setFinanced] = useState<ApiInvoice | null>(null);

  const runUw = async () => {
    setBusy("uw"); setErr(null);
    try { setUw(await underwrite(inv.id)); } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); } finally { setBusy(null); }
  };
  const runFin = async () => {
    setBusy("fin"); setErr(null);
    try { const r = await financeInvoice(inv.id); setFinanced(r); onChanged(); } catch (e) { setErr(e instanceof Error ? e.message : "Financing failed"); } finally { setBusy(null); }
  };

  const row = (k: string, v: string) => (
    <div className="flex items-center justify-between py-1.5 text-[13px]"><span className="text-z-muted">{k}</span><span className="tnum font-medium text-z-ink">{v}</span></div>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="z-card relative h-full w-full max-w-md overflow-y-auto rounded-none border-l border-z-line p-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-[17px] font-semibold text-white">{inv.creditor_name}</div>
            <div className="text-[13px] text-z-muted">→ {inv.debtor_name}</div>
            <div className="mt-0.5 font-mono text-[11.5px] text-z-muted">{inv.reference}</div>
          </div>
          <button onClick={onClose} className="text-z-muted hover:text-white"><X className="size-5" /></button>
        </div>

        <div className="mt-5 rounded-xl border border-z-line/60 bg-z-base/40 px-4 py-2">
          {row("Amount", usd(Number(inv.amount)))}
          {row("Currency", inv.currency)}
          {row("Status", inv.status)}
          {row("Advance rate", `${(Number(inv.advance_rate) * 100).toFixed(0)}%`)}
          {inv.due_date && row("Due", inv.due_date)}
          {inv.financing_tx_hash && row("Finance tx", inv.financing_tx_hash.slice(0, 12) + "…")}
        </div>

        {err && <div className="mt-4 flex items-start gap-2 rounded-lg bg-z-coral/10 px-3 py-2 text-[12.5px] text-z-coral"><AlertCircle className="mt-0.5 size-4 shrink-0" />{err}</div>}

        {financed ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-z-mint/10 px-3 py-2.5 text-[13px] text-z-mint"><Check className="size-4" /> Advanced on-chain — {usd(Number(financed.financed_amount ?? 0))} released.</div>
        ) : uw ? (
          <div className="mt-4 space-y-2 rounded-xl border border-z-line/60 bg-z-base/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[12px] uppercase tracking-wide text-z-muted">Underwriting</span>
              <Pill tone={uw.decision === "APPROVE" ? "mint" : uw.decision === "REVIEW" ? "amber" : "coral"}>{uw.decision}</Pill>
            </div>
            {row("Score", `${uw.score}/100`)}
            {row("Advance rate", `${(uw.advance_rate * 100).toFixed(0)}%`)}
            {row("Priced spread", `${uw.priced_spread.toFixed(1)}%`)}
            {row("Expected loss", usd(uw.expected_loss))}
            {uw.reasons?.[0] && <p className="pt-1 text-[12px] text-z-muted">{uw.reasons[0]}</p>}
          </div>
        ) : null}

        <div className="mt-5 flex gap-2">
          <button onClick={runUw} disabled={busy != null} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-z-line/70 bg-z-panel/60 py-2.5 text-[13px] font-medium text-z-ink transition-colors hover:border-z-blue/40 disabled:opacity-50">
            {busy === "uw" ? <Loader2 className="size-4 animate-spin" /> : null} Run underwriting
          </button>
          {inv.status === "draft" && (
            <button onClick={runFin} disabled={busy != null} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-z-mint py-2.5 text-[13px] font-semibold text-z-base transition-colors hover:bg-z-mint/90 disabled:opacity-50">
              {busy === "fin" ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />} Finance on-chain
            </button>
          )}
        </div>
        <p className="mt-3 text-[11px] text-z-muted">Underwriting runs the real verify→assess pipeline. Financing originates the advance on XRPL Devnet (may take a few seconds).</p>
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
        <button onClick={() => setCreating(true)} className="flex items-center gap-2 rounded-xl bg-z-mint px-3.5 py-2 text-[13px] font-semibold text-z-base transition-colors hover:bg-z-mint/90">
          <Plus className="size-4" /> New invoice
        </button>
      </div>

      {loading ? (
        <Panel className="flex items-center justify-center gap-2 py-16 text-z-muted"><Loader2 className="size-4 animate-spin" /> Loading invoices…</Panel>
      ) : error ? (
        <Panel className="flex flex-col items-center gap-3 py-14 text-center">
          <AlertCircle className="size-6 text-z-coral" />
          <p className="text-[14px] text-z-muted">Couldn't reach the API. {error}</p>
          <button onClick={refetch} className="rounded-lg border border-z-line/70 px-3 py-1.5 text-[13px] text-z-ink hover:border-z-mint/40">Retry</button>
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
                <div className="flex flex-1 flex-col gap-2.5 rounded-2xl bg-white/[0.015] p-2">
                  {items.length === 0 ? (
                    <div className="grid h-20 place-items-center rounded-xl border border-dashed border-z-line/50 text-[11px] text-z-muted">empty</div>
                  ) : items.map((inv) => (
                    <button key={inv.id} onClick={() => setDetail(inv)} className="z-card w-full rounded-xl p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-z-line2">
                      <div className="truncate text-[13.5px] font-semibold text-white">{inv.creditor_name}</div>
                      <div className="truncate text-[11.5px] text-z-muted">→ {inv.debtor_name}</div>
                      <div className="mt-2.5 flex items-end justify-between border-t border-z-line/50 pt-2.5">
                        <span className="tnum text-[16px] font-semibold text-white">{usd(Number(inv.amount))}</span>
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
