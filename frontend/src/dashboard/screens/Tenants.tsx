import { Eye } from "lucide-react";
import { Eyebrow, Panel, Pill } from "../components/primitives";
import { getInvoices, getTenants } from "../data/mock";
import { usd } from "../lib/format";

const statusTone = { active: "mint", onboarding: "blue", review: "amber" } as const;

export function Tenants({ onViewAs }: { onViewAs: (tenantId: string) => void }) {
  const tenants = getTenants();
  const totalExposure = tenants.reduce((s, t) => s + t.exposure, 0);

  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-3">
        <Panel>
          <Eyebrow>Tenants</Eyebrow>
          <div className="mt-2 text-[30px] font-semibold text-white">{tenants.length}</div>
          <p className="text-[12.5px] text-z-muted">exporter accounts on the platform</p>
        </Panel>
        <Panel>
          <Eyebrow>Total exposure</Eyebrow>
          <div className="mt-2 tnum font-mono text-[30px] font-semibold text-white">{usd(totalExposure, { compact: true })}</div>
          <p className="text-[12.5px] text-z-muted">outstanding across all tenants</p>
        </Panel>
        <Panel>
          <Eyebrow>Onboarding</Eyebrow>
          <div className="mt-2 text-[30px] font-semibold text-z-blue">{tenants.filter((t) => t.status === "onboarding").length}</div>
          <p className="text-[12.5px] text-z-muted">accounts completing verification</p>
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
          {tenants.map((t) => (
            <div key={t.id} className="grid grid-cols-[1.8fr_1fr_1fr_0.9fr_auto] items-center gap-3 px-5 py-3.5">
              <div className="min-w-0">
                <div className="truncate text-[14px] font-medium text-white">{t.name}</div>
                <div className="font-mono text-[11.5px] text-z-muted">{t.city} · {t.rfc}</div>
              </div>
              <span className="tnum text-right font-mono text-[13.5px] text-white">{usd(t.exposure, { compact: true })}</span>
              <span className="tnum text-right font-mono text-[13.5px] text-z-ink">{getInvoices(t.id).length}</span>
              <span><Pill tone={statusTone[t.status]}>{t.status}</Pill></span>
              <button
                onClick={() => onViewAs(t.id)}
                className="flex items-center gap-1.5 rounded-lg border border-z-line/70 bg-z-panel/50 px-3 py-1.5 text-[12px] font-medium text-z-ink transition-colors hover:border-z-mint/40 hover:text-z-mint"
              >
                <Eye className="size-3.5" /> View as
              </button>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
