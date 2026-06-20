import { useMemo } from "react";
import { AlertCircle, ArrowUpRight, Eye, Loader2 } from "lucide-react";
import { Eyebrow, Panel, Pill } from "../components/primitives";
import { fetchAllInvoices } from "../data/api";
import { useAsync } from "../data/useApi";
import { tenantsFrom, type EntityRow } from "../lib/derive";
import { shortHash, usd } from "../lib/format";

// Status of an exporter account, derived from their invoice history.
function tenantStatus(t: EntityRow): { label: string; tone: "mint" | "blue" | "amber" } {
  if (t.stats.financed + t.stats.settled > 0) return { label: "active", tone: "mint" };
  if (t.stats.draft > 0) return { label: "onboarding", tone: "amber" };
  return { label: "idle", tone: "blue" };
}

export function Tenants({
  onViewAs,
  onOpen,
}: {
  onViewAs: (tenantId: string) => void;
  onOpen: (name: string) => void;
}) {
  const { data, loading, error, refetch } = useAsync(fetchAllInvoices);
  const tenants = useMemo(() => (data ? tenantsFrom(data) : []), [data]);
  const totalExposure = tenants.reduce((s, t) => s + t.stats.outstanding, 0);
  const onboarding = tenants.filter((t) => tenantStatus(t).label === "onboarding").length;

  if (loading) {
    return (
      <Panel className="flex items-center justify-center gap-2 py-20 text-z-muted">
        <Loader2 className="size-4 animate-spin" /> Loading exporter accounts…
      </Panel>
    );
  }
  if (error) {
    return (
      <Panel className="flex flex-col items-center gap-3 py-16 text-center">
        <AlertCircle className="size-6 text-z-coral" />
        <p className="text-[14px] text-z-muted">Couldn't reach the API. {error}</p>
        <button onClick={refetch} className="rounded-lg border border-z-line px-3 py-1.5 text-[13px] text-z-ink hover:border-z-mint/40">
          Retry
        </button>
      </Panel>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-3">
        <Panel>
          <Eyebrow>Tenants</Eyebrow>
          <div className="mt-2 text-[30px] font-semibold text-z-ink">{tenants.length}</div>
          <p className="text-[12.5px] text-z-muted">exporter accounts on the platform</p>
        </Panel>
        <Panel>
          <Eyebrow>Outstanding exposure</Eyebrow>
          <div className="mt-2 tnum font-mono text-[30px] font-semibold text-z-ink">{usd(totalExposure, { compact: true })}</div>
          <p className="text-[12.5px] text-z-muted">live advances across all tenants</p>
        </Panel>
        <Panel>
          <Eyebrow>Onboarding</Eyebrow>
          <div className="mt-2 text-[30px] font-semibold text-z-amber">{onboarding}</div>
          <p className="text-[12.5px] text-z-muted">accounts with submitted, not-yet-advanced paper</p>
        </Panel>
      </div>

      <Panel pad={false} className="overflow-hidden">
        <div className="grid grid-cols-[1.8fr_1fr_1fr_0.9fr_auto] gap-3 border-b border-z-line/50 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-z-muted">
          <span>Tenant</span>
          <span className="text-right">Exposure</span>
          <span className="text-right">Invoices</span>
          <span>Status</span>
          <span />
        </div>
        <div className="divide-y divide-z-line/40">
          {tenants.length === 0 ? (
            <div className="px-5 py-12 text-center text-[13px] text-z-muted">No exporter accounts on the ledger yet.</div>
          ) : (
            tenants.map((t) => {
              const st = tenantStatus(t);
              return (
                <div
                  key={t.name}
                  onClick={() => onOpen(t.name)}
                  className="grid cursor-pointer grid-cols-[1.8fr_1fr_1fr_0.9fr_auto] items-center gap-3 px-5 py-3.5 transition-colors hover:bg-black/[0.018]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-[14px] font-medium text-z-ink">
                      {t.name}
                      <ArrowUpRight className="size-3.5 shrink-0 text-z-muted" />
                    </div>
                    <div className="font-mono text-[11.5px] text-z-muted">
                      {t.country}{t.address ? ` · ${shortHash(t.address, 5, 4)}` : ""}
                    </div>
                  </div>
                  <span className="tnum text-right font-mono text-[13.5px] text-z-ink">{usd(t.stats.outstanding, { compact: true })}</span>
                  <span className="tnum text-right font-mono text-[13.5px] text-z-ink">{t.stats.count}</span>
                  <span><Pill tone={st.tone}>{st.label}</Pill></span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewAs(t.name);
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-z-line/70 bg-z-panel/50 px-3 py-1.5 text-[12px] font-medium text-z-ink transition-colors hover:border-z-mint/40 hover:text-z-mint"
                  >
                    <Eye className="size-3.5" /> View as
                  </button>
                </div>
              );
            })
          )}
        </div>
      </Panel>
    </div>
  );
}
