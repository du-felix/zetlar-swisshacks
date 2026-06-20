import { ArrowUpRight, Banknote, Clock, Loader2, Zap } from "lucide-react";
import { BankButton, BankCard } from "../components/bank";
import { getTenant } from "../../dashboard/data/mock";
import { listInvoices } from "../../dashboard/data/api";
import { useAsync } from "../../dashboard/data/useApi";
import { usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";
import type { TenantRoute } from "../TenantApp";

export function Home({ tenantId, go }: { tenantId: string; go: (r: TenantRoute, opts?: { invoiceId?: string }) => void }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const { data, loading } = useAsync(() => listInvoices({ creditor: tenant.name }));
  const mine = data?.results ?? [];

  const advances = mine.filter((i) => ["financed", "settled"].includes(i.status));
  const available = advances.reduce((s, i) => s + Number(i.financed_amount ?? Number(i.amount) * Number(i.advance_rate)), 0);
  // Reserve still owed to the exporter (face − advance), released when the buyer pays.
  const inTransit = mine.filter((i) => i.status === "financed").reduce((s, i) => {
    const face = Number(i.amount);
    const adv = Number(i.financed_amount ?? face * Number(i.advance_rate));
    return s + Math.max(0, face - adv);
  }, 0);
  const eligible = mine.filter((i) => i.status === "draft");
  const recent = advances.slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-[27px] font-medium tracking-tight text-bank-ink">{t.home.greeting}, {tenant.name}</h1>
        <p className="text-[14px] text-bank-muted">{tenant.city} · RFC {tenant.rfc}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <BankCard className="p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.1em] text-bank-muted">
                {t.home.available}
                <span className="rounded bg-bank-soft px-1.5 py-0.5 font-mono text-[10.5px] tracking-normal text-bank-ink2">USD</span>
              </div>
              <div className="tnum mt-2 flex items-center gap-3 font-serif text-[46px] font-medium leading-none text-bank-ink">
                {loading ? <Loader2 className="size-7 animate-spin text-bank-muted" /> : usd(available)}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[13.5px] text-bank-muted">
                <Clock className="size-4 text-bank-bronze" />
                <span className="tnum font-medium text-bank-ink">{usd(inTransit)}</span> {t.home.inTransit.toLowerCase()}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {tenant.ibans.map((a) => (
                <div key={a.iban} className="rounded-xl border border-bank-line bg-bank-soft px-3.5 py-2.5">
                  <div className="text-[11px] text-bank-muted">{a.label}</div>
                  <div className="tnum mt-0.5 font-mono text-[12px] text-bank-ink">{a.iban}</div>
                </div>
              ))}
            </div>
          </div>
        </BankCard>

        <BankCard className="flex flex-col justify-between bg-gradient-to-br from-bank-bronzebg to-bank-surface p-6">
          <div>
            <span className="grid size-10 place-items-center rounded-lg bg-bank-navy text-bank-bronze"><Zap className="size-5" /></span>
            <h2 className="mt-3 text-[17px] font-semibold tracking-tight text-bank-ink">{t.home.cta}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-bank-muted">{t.home.ctaSub}</p>
          </div>
          <div className="mt-4">
            {eligible.length > 0 && <div className="mb-2 text-[12.5px] font-medium text-bank-bronze">{eligible.length} {t.home.eligible}</div>}
            <BankButton onClick={() => go("invoices")} className="w-full">{t.home.payEarly} <ArrowUpRight className="size-4" /></BankButton>
          </div>
        </BankCard>
      </div>

      <BankCard>
        <div className="flex items-center justify-between border-b border-bank-line px-5 py-4">
          <h3 className="text-[15px] font-semibold tracking-tight text-bank-ink">{t.home.recent}</h3>
          <button onClick={() => go("payments")} className="text-[13px] font-medium text-bank-bronze hover:underline">{t.common.viewAll}</button>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-10 text-[14px] text-bank-muted"><Loader2 className="size-4 animate-spin" /> {t.states.loading}</div>
        ) : recent.length === 0 ? (
          <div className="px-5 py-10 text-center text-[14px] text-bank-muted">{t.states.emptyInvoices}</div>
        ) : (
          <div className="divide-y divide-bank-line">
            {recent.map((i) => (
              <button key={i.id} onClick={() => go("invoiceDetail", { invoiceId: String(i.id) })} className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-bank-soft">
                <span className="grid size-9 place-items-center rounded-full bg-bank-mintbg text-bank-mint"><Banknote className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium text-bank-ink">Early payment · {i.reference}</div>
                  <div className="text-[12.5px] text-bank-muted">{i.debtor_name}</div>
                </div>
                <div className="tnum text-right text-[14px] font-semibold text-bank-mint">+{usd(Number(i.financed_amount ?? Number(i.amount) * Number(i.advance_rate)))}</div>
              </button>
            ))}
          </div>
        )}
      </BankCard>
    </div>
  );
}
