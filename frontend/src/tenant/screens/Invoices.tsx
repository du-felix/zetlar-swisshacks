import { ArrowRight } from "lucide-react";
import { BankButton, BankCard, StageBadge } from "../components/bank";
import { getInvoices } from "../../dashboard/data/mock";
import { dateShort, usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";
import type { TenantRoute } from "../TenantApp";

export function Invoices({ tenantId, go }: { tenantId: string; go: (r: TenantRoute, opts?: { invoiceId?: string }) => void }) {
  const { t } = useLang();
  const invoices = getInvoices(tenantId);

  const isEligible = (stage: string, decision: string) =>
    decision === "APPROVE" && ["approved", "buyer_confirmed"].includes(stage);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-bank-ink">{t.invoices.title}</h1>
        <p className="text-[14px] text-bank-muted">{t.invoices.sub}</p>
      </div>

      <BankCard>
        {/* header (desktop) */}
        <div className="hidden grid-cols-[1.6fr_1fr_0.9fr_1fr_auto] gap-3 border-b border-bank-line px-5 py-3 text-[12px] font-medium uppercase tracking-wide text-bank-muted md:grid">
          <span>{t.invoices.buyer}</span>
          <span className="text-right">{t.invoices.amount}</span>
          <span className="text-right">{t.invoices.due}</span>
          <span>{t.invoices.status}</span>
          <span />
        </div>
        {invoices.length === 0 ? (
          <div className="px-5 py-12 text-center text-[14px] text-bank-muted">{t.invoices.none}</div>
        ) : (
          <div className="divide-y divide-bank-line">
            {invoices.map((inv) => {
              const eligible = isEligible(inv.stage, inv.decision);
              return (
                <div key={inv.id} className="grid grid-cols-2 items-center gap-3 px-5 py-4 md:grid-cols-[1.6fr_1fr_0.9fr_1fr_auto]">
                  <div className="min-w-0">
                    <div className="truncate text-[14.5px] font-medium text-bank-ink">{inv.buyer}</div>
                    <div className="font-mono text-[12px] text-bank-muted">{inv.ref}</div>
                  </div>
                  <div className="tnum text-right text-[14.5px] font-semibold text-bank-ink">{usd(inv.amount)}</div>
                  <div className="hidden text-right text-[13px] text-bank-muted md:block">{dateShort(inv.dueDate)}</div>
                  <div className="hidden md:block"><StageBadge stage={inv.stage} label={t.invoices.statuses[inv.stage]} /></div>
                  <div className="col-span-2 mt-2 flex items-center justify-between md:col-span-1 md:mt-0 md:justify-end">
                    <div className="md:hidden"><StageBadge stage={inv.stage} label={t.invoices.statuses[inv.stage]} /></div>
                    {eligible ? (
                      <BankButton variant="primary" onClick={() => go("financing", { invoiceId: inv.id })} className="px-3.5 py-2 text-[13px]">
                        {t.invoices.request} <ArrowRight className="size-3.5" />
                      </BankButton>
                    ) : inv.advanceRate > 0 ? (
                      <span className="text-[13px] text-bank-mint">{(inv.advanceRate * 100).toFixed(0)}% {t.invoices.advance.toLowerCase()}</span>
                    ) : (
                      <span className="text-[13px] text-bank-muted">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BankCard>
    </div>
  );
}
