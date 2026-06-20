import { cn } from "@/lib/utils";
import { Money, Pill } from "../components/primitives";
import { SignalCluster } from "../components/Verification";
import { getInvoices } from "../data/mock";
import { STAGE_LABEL, STAGE_ORDER, type Invoice, type Stage } from "../data/types";

const stageAccent: Partial<Record<Stage, string>> = {
  submitted: "bg-z-muted",
  verifying: "bg-z-amber",
  buyer_confirmed: "bg-z-blue",
  approved: "bg-z-blue",
  advanced: "bg-z-mint",
  maturing: "bg-z-mint",
  repaid: "bg-z-mint",
  disputed: "bg-z-coral",
};

function DealCard({ inv, onOpen }: { inv: Invoice; onOpen: (id: string) => void }) {
  const decisionTone = inv.decision === "APPROVE" ? "mint" : inv.decision === "REVIEW" ? "amber" : "coral";
  return (
    <button
      onClick={() => onOpen(inv.id)}
      className="z-card group w-full rounded-xl p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-z-line2 hover:shadow-[0_18px_40px_-22px_rgba(0,0,0,0.9)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[13.5px] font-semibold text-white">{inv.exporter}</div>
          <div className="truncate text-[11.5px] text-z-muted">→ {inv.buyer}</div>
        </div>
        <SignalCluster signals={inv.verification} />
      </div>

      <div className="mt-3 flex items-end justify-between">
        <Money amount={inv.amount} className="text-[18px] font-semibold text-white" />
        <span className="font-mono text-[11px] text-z-muted">{inv.termDays}d term</span>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-z-line/50 pt-2.5">
        <Pill tone={decisionTone as "mint"}>{inv.decision}</Pill>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          {inv.advanceRate > 0 && <span className="text-z-mint">{(inv.advanceRate * 100).toFixed(0)}% adv</span>}
          {inv.insured && <span className="text-z-blue">insured</span>}
        </div>
      </div>
    </button>
  );
}

export function Pipeline({ onOpen }: { onOpen: (id: string) => void }) {
  const invoices = getInvoices();
  const columns: { stage: Stage; items: Invoice[] }[] = [
    ...STAGE_ORDER.map((stage) => ({ stage, items: invoices.filter((i) => i.stage === stage) })),
    { stage: "disputed" as Stage, items: invoices.filter((i) => i.stage === "disputed") },
  ];
  const totalValue = invoices
    .filter((i) => !["repaid", "disputed"].includes(i.stage))
    .reduce((s, i) => s + i.amount, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Pill tone="mint" dot>
          {invoices.length} deals in flow
        </Pill>
        <span className="text-[13px] text-z-muted">
          <span className="tnum font-mono text-z-ink">${totalValue.toLocaleString()}</span> active across the corridor
        </span>
      </div>

      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
        {columns.map(({ stage, items }) => (
          <div key={stage} className="flex w-[266px] shrink-0 flex-col">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span className={cn("size-2 rounded-full", stageAccent[stage])} />
                <span className="text-[12.5px] font-semibold text-z-ink">{STAGE_LABEL[stage]}</span>
              </div>
              <span className="tnum font-mono text-[11px] text-z-muted">{items.length}</span>
            </div>
            <div className="flex flex-1 flex-col gap-2.5 rounded-2xl bg-white/[0.015] p-2">
              {items.length === 0 ? (
                <div className="grid h-20 place-items-center rounded-xl border border-dashed border-z-line/50 text-[11px] text-z-muted">
                  empty
                </div>
              ) : (
                items.map((inv) => <DealCard key={inv.id} inv={inv} onOpen={onOpen} />)
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
