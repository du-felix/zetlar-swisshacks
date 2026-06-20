import { useMemo } from "react";
import { AlertCircle, ArrowUpRight, Loader2 } from "lucide-react";
import { Panel, Pill } from "../components/primitives";
import { DetailHeader, Kpi, RiskProfile, TxTable } from "../components/entity";
import { fetchAllInvoices, listAssessments } from "../data/api";
import { useAsync } from "../data/useApi";
import { aggregateRisk, buyerRow, n, tenantsFrom } from "../lib/derive";
import { pct, usd } from "../lib/format";

export function BuyerDetail({
  name,
  onBack,
  onOpenTenant,
}: {
  name: string;
  onBack: () => void;
  onOpenTenant: (tenant: string) => void;
}) {
  const invoicesQ = useAsync(fetchAllInvoices);
  const assessQ = useAsync(listAssessments);

  const buyer = useMemo(
    () => (invoicesQ.data ? buyerRow(invoicesQ.data, name) : null),
    [invoicesQ.data, name],
  );

  const risk = useMemo(() => {
    if (!buyer || !assessQ.data) return null;
    const ids = new Set(buyer.invoices.map((i) => i.id));
    const rows = assessQ.data.filter((a) => ids.has(a.invoice));
    const faceById = new Map(buyer.invoices.map((i) => [i.id, n(i.amount)] as const));
    return aggregateRisk(rows, faceById);
  }, [buyer, assessQ.data]);

  const exporters = useMemo(() => (buyer ? tenantsFrom(buyer.invoices) : []), [buyer]);

  if (invoicesQ.loading) {
    return (
      <Panel className="flex items-center justify-center gap-2 py-20 text-z-muted">
        <Loader2 className="size-4 animate-spin" /> Loading buyer…
      </Panel>
    );
  }
  if (invoicesQ.error) {
    return (
      <Panel className="flex flex-col items-center gap-3 py-16 text-center">
        <AlertCircle className="size-6 text-z-coral" />
        <p className="text-[14px] text-z-muted">Couldn't reach the API. {invoicesQ.error}</p>
        <button onClick={invoicesQ.refetch} className="rounded-lg border border-z-line px-3 py-1.5 text-[13px] text-z-ink hover:border-z-mint/40">
          Retry
        </button>
      </Panel>
    );
  }
  if (!buyer) {
    return (
      <Panel className="grid place-items-center py-16 text-center">
        <p className="text-z-muted">No buyer named “{name}” on the ledger.</p>
        <button onClick={onBack} className="mt-3 text-sm text-z-mint hover:underline">← Back</button>
      </Panel>
    );
  }

  const s = buyer.stats;
  const ratingBand = risk && risk.assessed > 0 ? risk.band : null;

  return (
    <div className="space-y-5">
      <DetailHeader
        eyebrow={`US buyer · obligor · ${buyer.country}`}
        title={buyer.name}
        backLabel="Back"
        onBack={onBack}
        meta={
          <>
            <span>{buyer.counterparties.length} exporter{buyer.counterparties.length === 1 ? "" : "s"} selling to them</span>
            <span>·</span>
            <span>{s.count} receivable{s.count === 1 ? "" : "s"}</span>
          </>
        }
        right={ratingBand ? <Pill tone={ratingBand <= "B" ? "mint" : ratingBand <= "C" ? "blue" : "amber"}>Implied band {ratingBand}</Pill> : null}
      />

      {/* the obligor's position with us */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Owed to us"
          tone={s.liveFace > 0 ? "blue" : "ink"}
          value={usd(s.liveFace, { compact: true })}
          sub={`${s.financed} open receivable${s.financed === 1 ? "" : "s"} we hold`}
        />
        <Kpi
          label="Collected"
          tone="mint"
          value={usd(s.settledFace, { compact: true })}
          sub={`${s.settled} receivable${s.settled === 1 ? "" : "s"} repaid in full`}
        />
        <Kpi
          label="Total billed"
          value={usd(s.faceTotal, { compact: true })}
          sub={`${s.count} invoice${s.count === 1 ? "" : "s"} raised against them`}
        />
        <Kpi
          label="Default probability"
          tone={risk && risk.avgPd > 0.04 ? "amber" : "ink"}
          value={risk && risk.assessed > 0 ? pct(risk.avgPd * 100, 2) : "—"}
          sub="weighted PD across their paper"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RiskProfile
            risk={risk}
            loading={assessQ.loading}
            error={assessQ.error}
            caption="This obligor is the credit we actually underwrite — they pay the receivable at maturity. The buyer-credit layer carries the score; a strong, confirmed buyer lifts every exporter that sells to them."
          />
        </div>

        {/* exporters selling to this buyer */}
        <Panel pad={false} className="self-start overflow-hidden">
          <div className="flex items-center justify-between border-b border-z-line/50 px-5 py-3.5">
            <span className="text-[14px] font-semibold text-z-ink">Exporters</span>
            <Pill tone="muted">{exporters.length}</Pill>
          </div>
          <div className="divide-y divide-z-line/40">
            {exporters.map((e) => (
              <button
                key={e.name}
                onClick={() => onOpenTenant(e.name)}
                className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-black/[0.018]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate text-[13.5px] font-medium text-z-ink group-hover:text-z-mint">
                    {e.name}
                    <ArrowUpRight className="size-3 shrink-0 text-z-muted transition-colors group-hover:text-z-mint" />
                  </div>
                  <div className="font-mono text-[11px] text-z-muted">{e.country} · {e.stats.count} invoice{e.stats.count === 1 ? "" : "s"}</div>
                </div>
                <div className="tnum font-mono text-[13px] text-z-ink">{usd(e.stats.faceTotal, { compact: true })}</div>
              </button>
            ))}
          </div>
        </Panel>
      </div>

      <TxTable
        invoices={buyer.invoices}
        counterpartyLabel="Exporter"
        counterpartyOf={(i) => i.creditor_name}
        onOpenCounterparty={onOpenTenant}
      />
    </div>
  );
}
