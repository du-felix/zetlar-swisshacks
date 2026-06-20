import { useState } from "react";
import { AlertCircle, ArrowRight, Loader2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { BankButton, BankCard } from "../components/bank";
import { CreateInvoice } from "../components/CreateInvoice";
import { getTenant } from "../../dashboard/data/mock";
import { listInvoices } from "../../dashboard/data/api";
import { mapStatus, STATUS_LABEL_EN, STATUS_LABEL_ES, type DisplayStatus } from "../../dashboard/data/clients";
import { useAsync } from "../../dashboard/data/useApi";
import { dateShort, usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";
import type { TenantRoute } from "../TenantApp";

const tone: Record<DisplayStatus, string> = {
  submitted: "bg-bank-amberbg text-bank-amber",
  advanced: "bg-bank-mintbg text-bank-mint",
  repaid: "bg-bank-mintbg text-bank-mint",
  cancelled: "bg-bank-dangerbg text-bank-danger",
};

export function Invoices({ tenantId, go }: { tenantId: string; go: (r: TenantRoute, opts?: { invoiceId?: string }) => void }) {
  const { t, lang } = useLang();
  const tenant = getTenant(tenantId)!;
  const { data, loading, error, refetch } = useAsync(() => listInvoices({ creditor: tenant.name }));
  const [creating, setCreating] = useState(false);
  const labels = lang === "es" ? STATUS_LABEL_ES : STATUS_LABEL_EN;

  const mine = data?.results ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-bank-ink">{t.invoices.title}</h1>
          <p className="text-[14px] text-bank-muted">{t.invoices.sub}</p>
        </div>
        <BankButton onClick={() => setCreating(true)}>
          <Plus className="size-4" /> {t.create.newInvoice}
        </BankButton>
      </div>

      <BankCard>
        <div className="hidden grid-cols-[1.6fr_1fr_0.9fr_1fr_13.5rem] gap-3 border-b border-bank-line px-5 py-3 text-[12px] font-medium uppercase tracking-wide text-bank-muted md:grid">
          <span>{t.invoices.buyer}</span><span className="text-right">{t.invoices.amount}</span><span className="text-right">{t.invoices.due}</span><span>{t.invoices.status}</span><span />
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-14 text-[14px] text-bank-muted">
            <Loader2 className="size-4 animate-spin" /> {t.states.loading}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <AlertCircle className="size-6 text-bank-danger" />
            <p className="text-[14px] text-bank-muted">{t.states.error}</p>
            <BankButton variant="secondary" onClick={refetch}>{t.states.retry}</BankButton>
          </div>
        ) : mine.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <p className="max-w-xs text-[14px] text-bank-muted">{t.states.emptyInvoices}</p>
            <BankButton onClick={() => setCreating(true)}><Plus className="size-4" /> {t.create.newInvoice}</BankButton>
          </div>
        ) : (
          <div className="divide-y divide-bank-line">
            {mine.map((inv) => {
              const ds = mapStatus(inv.status);
              const eligible = inv.status === "draft";
              return (
                <div
                  key={inv.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => go("invoiceDetail", { invoiceId: String(inv.id) })}
                  onKeyDown={(e) => { if (e.key === "Enter") go("invoiceDetail", { invoiceId: String(inv.id) }); }}
                  className="grid cursor-pointer grid-cols-2 items-center gap-3 px-5 py-4 transition-colors hover:bg-bank-soft md:grid-cols-[1.6fr_1fr_0.9fr_1fr_13.5rem]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[14.5px] font-medium text-bank-ink">{inv.debtor_name}</div>
                    <div className="font-mono text-[12px] text-bank-muted">{inv.reference}</div>
                  </div>
                  <div className="tnum text-right text-[14.5px] font-semibold text-bank-ink">{usd(Number(inv.amount))}</div>
                  <div className="hidden text-right text-[13px] text-bank-muted md:block">{dateShort(inv.due_date)}</div>
                  <div className="hidden md:block">
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", tone[ds])}>
                      <span className="size-1.5 rounded-full bg-current" />{labels[ds]}
                    </span>
                  </div>
                  <div className="col-span-2 mt-2 flex items-center justify-between md:col-span-1 md:mt-0 md:justify-end">
                    <span className={cn("md:hidden inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", tone[ds])}>{labels[ds]}</span>
                    {eligible ? (
                      <BankButton onClick={() => go("invoiceDetail", { invoiceId: String(inv.id) })} className="px-3.5 py-2 text-[13px]">
                        {t.invoices.request} <ArrowRight className="size-3.5" />
                      </BankButton>
                    ) : inv.status === "financed" ? (
                      <div className="text-right">
                        <div className="text-[13px] text-bank-mint">{(Number(inv.advance_rate) * 100).toFixed(0)}% {t.invoices.advance.toLowerCase()}</div>
                        <div className="text-[12px] text-bank-muted">{t.invoices.reservePending} · {usd(Math.max(0, Number(inv.amount) - Number(inv.financed_amount ?? Number(inv.amount) * Number(inv.advance_rate))))}</div>
                      </div>
                    ) : <span className="text-[13px] text-bank-muted">—</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BankCard>

      {creating && (
        <CreateInvoice
          creditorName={tenant.name}
          onClose={() => setCreating(false)}
          onCreated={() => { setCreating(false); refetch(); }}
        />
      )}
    </div>
  );
}
