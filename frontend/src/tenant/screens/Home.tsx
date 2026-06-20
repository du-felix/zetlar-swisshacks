import { ArrowUpRight, Banknote, Clock, Zap } from "lucide-react";
import { BankButton, BankCard, StageBadge } from "../components/bank";
import { getInvoices, getTenant, getTxns } from "../../dashboard/data/mock";
import { usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";
import type { TenantRoute } from "../TenantApp";

export function Home({ tenantId, go }: { tenantId: string; go: (r: TenantRoute) => void }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const invoices = getInvoices(tenantId);
  const eligible = invoices.filter((i) => i.decision === "APPROVE" && ["approved", "buyer_confirmed"].includes(i.stage));
  const txns = getTxns(tenantId).slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold text-bank-ink">
          {t.home.greeting}, {tenant.name}
        </h1>
        <p className="text-[14px] text-bank-muted">{tenant.city} · RFC {tenant.rfc}</p>
      </div>

      {/* balance + CTA */}
      <div className="grid gap-5 lg:grid-cols-3">
        <BankCard className="p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <div className="text-[13px] font-medium text-bank-muted">{t.home.available}</div>
              <div className="tnum mt-1.5 text-[40px] font-semibold leading-none text-bank-ink">{usd(tenant.availableBalance)}</div>
              <div className="mt-3 flex items-center gap-2 text-[13.5px] text-bank-muted">
                <Clock className="size-4 text-bank-blue" />
                <span className="tnum font-medium text-bank-ink">{usd(tenant.inTransit)}</span> {t.home.inTransit.toLowerCase()}
              </div>
            </div>
            <div className="flex gap-2">
              {tenant.ibans.map((a) => (
                <div key={a.iban} className="rounded-xl border border-bank-line bg-bank-soft px-3.5 py-2.5">
                  <div className="text-[11px] text-bank-muted">{a.label}</div>
                  <div className="tnum mt-0.5 font-mono text-[12px] text-bank-ink">{a.iban}</div>
                </div>
              ))}
            </div>
          </div>
        </BankCard>

        {/* get paid early */}
        <BankCard className="flex flex-col justify-between bg-gradient-to-br from-bank-mintbg to-bank-surface p-6">
          <div>
            <span className="grid size-10 place-items-center rounded-xl bg-bank-mint text-white">
              <Zap className="size-5" />
            </span>
            <h2 className="mt-3 text-[17px] font-semibold text-bank-ink">{t.home.cta}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-bank-muted">{t.home.ctaSub}</p>
          </div>
          <div className="mt-4">
            {eligible.length > 0 && (
              <div className="mb-2 text-[12.5px] text-bank-mint">
                {eligible.length} {t.home.eligible}
              </div>
            )}
            <BankButton onClick={() => go("financing")} className="w-full">
              {t.home.payEarly} <ArrowUpRight className="size-4" />
            </BankButton>
          </div>
        </BankCard>
      </div>

      {/* recent activity */}
      <BankCard>
        <div className="flex items-center justify-between border-b border-bank-line px-5 py-4">
          <h3 className="text-[15px] font-semibold text-bank-ink">{t.home.recent}</h3>
          <button onClick={() => go("payments")} className="text-[13px] font-medium text-bank-mint hover:underline">
            {t.common.viewAll}
          </button>
        </div>
        {txns.length === 0 ? (
          <div className="px-5 py-10 text-center text-[14px] text-bank-muted">—</div>
        ) : (
          <div className="divide-y divide-bank-line">
            {txns.map((tx) => {
              const positive = tx.amount > 0;
              return (
                <div key={tx.id} className="flex items-center gap-4 px-5 py-3.5">
                  <span className={`grid size-9 place-items-center rounded-full ${positive ? "bg-bank-mintbg text-bank-mint" : "bg-bank-soft text-bank-muted"}`}>
                    <Banknote className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-bank-ink">{tx.description}</div>
                    <div className="text-[12.5px] text-bank-muted">{tx.counterparty}</div>
                  </div>
                  <div className="text-right">
                    <div className={`tnum text-[14px] font-semibold ${positive ? "text-bank-mint" : "text-bank-ink"}`}>
                      {positive ? "+" : "−"}{usd(Math.abs(tx.amount))}
                    </div>
                    {tx.status === "pending" && <div className="text-[11px] text-bank-amber">{t.pay.pending}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BankCard>

      {/* eligible invoices teaser */}
      {eligible.length > 0 && (
        <BankCard>
          <div className="flex items-center justify-between border-b border-bank-line px-5 py-4">
            <h3 className="text-[15px] font-semibold text-bank-ink">{t.invoices.eligibleTag} · {t.home.payEarly}</h3>
          </div>
          <div className="divide-y divide-bank-line">
            {eligible.map((inv) => (
              <button key={inv.id} onClick={() => go("financing")} className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-bank-soft">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-bank-ink">{inv.buyer}</div>
                  <div className="font-mono text-[12px] text-bank-muted">{inv.ref}</div>
                </div>
                <StageBadge stage={inv.stage} label={t.invoices.statuses[inv.stage]} />
                <div className="tnum w-28 text-right text-[14px] font-semibold text-bank-ink">{usd(inv.amount)}</div>
              </button>
            ))}
          </div>
        </BankCard>
      )}
    </div>
  );
}
