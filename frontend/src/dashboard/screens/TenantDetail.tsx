import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowUpRight, Eye, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Eyebrow, Panel, Pill } from "../components/primitives";
import { DetailHeader, Kpi, RiskProfile, TxTable } from "../components/entity";
import { KycDrawer } from "../components/KycDrawer";
import { fetchAllInvoices, getCredentials, listAssessments } from "../data/api";
import { useAsync } from "../data/useApi";
import { aggregateRisk, buyersFrom, n, tenantRow } from "../lib/derive";
import { pct, shortHash, usd } from "../lib/format";

export function TenantDetail({
  name,
  onBack,
  onOpenBuyer,
  onViewAs,
}: {
  name: string;
  onBack: () => void;
  onOpenBuyer: (buyer: string) => void;
  onViewAs: (tenantId: string) => void;
}) {
  const invoicesQ = useAsync(fetchAllInvoices);
  const assessQ = useAsync(listAssessments);

  const tenant = useMemo(
    () => (invoicesQ.data ? tenantRow(invoicesQ.data, name) : null),
    [invoicesQ.data, name],
  );

  const risk = useMemo(() => {
    if (!tenant || !assessQ.data) return null;
    const ids = new Set(tenant.invoices.map((i) => i.id));
    const rows = assessQ.data.filter((a) => ids.has(a.invoice));
    const faceById = new Map(tenant.invoices.map((i) => [i.id, n(i.amount)] as const));
    return aggregateRisk(rows, faceById);
  }, [tenant, assessQ.data]);

  const buyers = useMemo(() => (tenant ? buyersFrom(tenant.invoices) : []), [tenant]);
  const rfc = useMemo(() => tenant?.invoices.find((i) => i.issuer_rfc)?.issuer_rfc, [tenant]);
  const [kycOpen, setKycOpen] = useState(false);

  // On-chain KYC (XLS-70) for the exporter wallet — best-effort. The screen
  // remounts per tenant (route is keyed), so kyc starts null on each tenant.
  const [kyc, setKyc] = useState<boolean | null>(null);
  useEffect(() => {
    const addr = tenant?.address;
    if (!addr) return;
    let alive = true;
    getCredentials(addr)
      .then((c) => {
        if (alive) setKyc(!!c.verified);
      })
      .catch(() => {
        /* leave as unknown — no KYC pill shown */
      });
    return () => {
      alive = false;
    };
  }, [tenant?.address]);

  if (invoicesQ.loading) {
    return (
      <Panel className="flex items-center justify-center gap-2 py-20 text-z-muted">
        <Loader2 className="size-4 animate-spin" /> Loading exporter…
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
  if (!tenant) {
    return (
      <Panel className="grid place-items-center py-16 text-center">
        <p className="text-z-muted">No exporter named “{name}” on the ledger.</p>
        <button onClick={onBack} className="mt-3 text-sm text-z-mint hover:underline">← Back to tenants</button>
      </Panel>
    );
  }

  const s = tenant.stats;

  return (
    <div className="space-y-5">
      <DetailHeader
        eyebrow={`Exporter · ${tenant.country}`}
        title={tenant.name}
        backLabel="Tenants"
        onBack={onBack}
        meta={
          <>
            {tenant.address && <span title={tenant.address}>{shortHash(tenant.address, 6, 4)}</span>}
            {tenant.address && <span>·</span>}
            <span>{tenant.counterparties.length} buyer{tenant.counterparties.length === 1 ? "" : "s"}</span>
            <span>·</span>
            <span>{s.count} invoice{s.count === 1 ? "" : "s"}</span>
          </>
        }
        right={
          <>
            <button
              onClick={() => setKycOpen(true)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors",
                kyc === true
                  ? "border-z-mint/40 bg-z-mint/10 text-z-mint hover:bg-z-mint/15"
                  : "border-z-amber/40 bg-z-amber/10 text-z-amber hover:bg-z-amber/15",
              )}
            >
              {kyc === true ? <ShieldCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
              {kyc === true ? "KYC verified" : kyc === false ? "Run KYC" : "KYC review"}
            </button>
            <button
              onClick={() => onViewAs(tenant.name)}
              className="flex items-center gap-1.5 rounded-lg border border-z-line/70 bg-z-panel/50 px-3 py-1.5 text-[12px] font-medium text-z-ink transition-colors hover:border-z-mint/40 hover:text-z-mint"
            >
              <Eye className="size-3.5" /> View as
            </button>
          </>
        }
      />

      {/* headline economics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Outstanding to us"
          tone={s.outstanding > 0 ? "blue" : "ink"}
          value={usd(s.outstanding, { compact: true })}
          sub={`${s.financed} live advance${s.financed === 1 ? "" : "s"}, awaiting repayment`}
        />
        <Kpi
          label="Total advanced"
          value={usd(s.advancedTotal, { compact: true })}
          sub={`${s.financed + s.settled} advance${s.financed + s.settled === 1 ? "" : "s"} originated on-chain`}
        />
        <Kpi
          label="Repaid"
          tone="mint"
          value={usd(s.settledFace, { compact: true })}
          sub={`${s.settled} invoice${s.settled === 1 ? "" : "s"} settled`}
        />
        <Kpi
          label="Avg advance rate"
          value={s.avgAdvanceRate > 0 ? pct(s.avgAdvanceRate * 100, 1) : "—"}
          sub="face-weighted across advances"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <RiskProfile
            risk={risk}
            loading={assessQ.loading}
            error={assessQ.error}
            caption="We underwrite the buyer, not the exporter — a thin-file exporter rides on strong, confirmed obligors. Scores are face-weighted across this exporter's invoices."
          />

          {/* buyers this exporter sells to */}
          <Panel pad={false} className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-z-line/50 px-5 py-3.5">
              <span className="text-[14px] font-semibold text-z-ink">Buyers</span>
              <Pill tone="muted">{buyers.length}</Pill>
            </div>
            <div className="divide-y divide-z-line/40">
              {buyers.map((b) => (
                <button
                  key={b.name}
                  onClick={() => onOpenBuyer(b.name)}
                  className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-black/[0.018]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-[13.5px] font-medium text-z-ink group-hover:text-z-mint">
                      {b.name}
                      <ArrowUpRight className="size-3 shrink-0 text-z-muted transition-colors group-hover:text-z-mint" />
                    </div>
                    <div className="font-mono text-[11px] text-z-muted">{b.country} · {b.stats.count} invoice{b.stats.count === 1 ? "" : "s"}</div>
                  </div>
                  <div className="text-right">
                    <div className="tnum font-mono text-[13px] text-z-ink">{usd(b.stats.faceTotal, { compact: true })}</div>
                    {b.stats.outstanding > 0 && <div className="font-mono text-[10.5px] text-z-blue">{usd(b.stats.outstanding, { compact: true })} live</div>}
                  </div>
                </button>
              ))}
            </div>
          </Panel>
        </div>

        {/* advance cadence / activity */}
        <Panel className="self-start">
          <Eyebrow>Advance cadence</Eyebrow>
          <div className="mt-3 space-y-3">
            <CadenceRow label="Financing requests" value={`${s.financed + s.settled}`} />
            <CadenceRow label="Advances / month" value={s.advancesPerMonth != null ? `${s.advancesPerMonth.toFixed(1)}` : "—"} />
            <CadenceRow label="Avg between invoices" value={s.cadenceDays != null ? `${s.cadenceDays.toFixed(0)} days` : "—"} />
            <CadenceRow label="Submitted (not advanced)" value={`${s.draft}`} />
            <CadenceRow label="Cancelled" value={`${s.cancelled}`} />
            <div className="my-1 border-t border-dashed border-z-line/60" />
            <CadenceRow label="Total billed" value={usd(s.faceTotal, { compact: true })} />
            <CadenceRow label="First seen" value={s.firstAt ? new Date(s.firstAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"} />
            <CadenceRow label="Latest invoice" value={s.lastAt ? new Date(s.lastAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"} />
          </div>
        </Panel>
      </div>

      <TxTable
        invoices={tenant.invoices}
        counterpartyLabel="Buyer"
        counterpartyOf={(i) => i.debtor_name}
        onOpenCounterparty={onOpenBuyer}
      />

      {kycOpen && (
        <KycDrawer
          address={tenant.address}
          name={tenant.name}
          country={tenant.country}
          rfc={rfc}
          initialVerified={kyc}
          onClose={() => setKycOpen(false)}
          onVerified={(v) => setKyc(v)}
        />
      )}
    </div>
  );
}

function CadenceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[12.5px] text-z-muted">{label}</span>
      <span className="tnum font-mono text-[12.5px] font-medium text-z-ink">{value}</span>
    </div>
  );
}
