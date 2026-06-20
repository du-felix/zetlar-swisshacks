import { useState } from "react";
import { ArrowRight, Check, ChevronLeft, CircleCheck, Clock, Shield } from "lucide-react";
import { BankButton, BankCard, StageBadge } from "../components/bank";
import { getInvoices } from "../../dashboard/data/mock";
import { usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";
import type { TenantRoute } from "../TenantApp";

export function Financing({
  tenantId,
  initialInvoiceId,
  go,
}: {
  tenantId: string;
  initialInvoiceId?: string;
  go: (r: TenantRoute) => void;
}) {
  const { t } = useLang();
  const eligible = getInvoices(tenantId).filter(
    (i) => i.decision === "APPROVE" && ["approved", "buyer_confirmed"].includes(i.stage),
  );
  const [selectedId, setSelectedId] = useState<string | undefined>(
    initialInvoiceId && eligible.some((i) => i.id === initialInvoiceId) ? initialInvoiceId : undefined,
  );
  const [done, setDone] = useState(false);
  const inv = eligible.find((i) => i.id === selectedId);

  if (done && inv) {
    const net = Math.round(inv.amount * inv.advanceRate - inv.amount * 0.03);
    return (
      <div className="mx-auto max-w-lg py-6">
        <BankCard className="p-8 text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-bank-mintbg text-bank-mint">
            <CircleCheck className="size-9" />
          </span>
          <h1 className="mt-5 text-[22px] font-semibold text-bank-ink">{t.fin.confirmed}</h1>
          <p className="mt-2 text-[14px] text-bank-muted">{t.fin.confirmedSub}</p>
          <div className="tnum mt-5 text-[34px] font-semibold text-bank-ink">+{usd(net)}</div>
          <div className="mt-1 text-[13px] text-bank-muted">{inv.ref} · {inv.buyer}</div>
          <div className="mt-7 flex gap-3">
            <BankButton variant="secondary" className="flex-1" onClick={() => go("invoices")}>{t.nav.invoices}</BankButton>
            <BankButton className="flex-1" onClick={() => go("home")}>{t.nav.home}</BankButton>
          </div>
        </BankCard>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-bank-ink">{t.fin.title}</h1>
        <p className="text-[14px] text-bank-muted">{inv ? t.fin.offer : t.fin.pick}</p>
      </div>

      {!inv ? (
        eligible.length === 0 ? (
          <BankCard className="px-5 py-12 text-center text-[14px] text-bank-muted">{t.fin.none}</BankCard>
        ) : (
          <BankCard>
            <div className="divide-y divide-bank-line">
              {eligible.map((e) => (
                <button key={e.id} onClick={() => setSelectedId(e.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-bank-soft">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium text-bank-ink">{e.buyer}</div>
                    <div className="font-mono text-[12px] text-bank-muted">{e.ref}</div>
                  </div>
                  <StageBadge stage={e.stage} label={t.invoices.statuses[e.stage]} />
                  <div className="tnum w-28 text-right text-[15px] font-semibold text-bank-ink">{usd(e.amount)}</div>
                  <ArrowRight className="size-4 text-bank-muted" />
                </button>
              ))}
            </div>
          </BankCard>
        )
      ) : (
        <>
          <button onClick={() => setSelectedId(undefined)} className="flex items-center gap-1 text-[13px] font-medium text-bank-muted hover:text-bank-ink">
            <ChevronLeft className="size-4" /> {t.fin.pick}
          </button>

          <BankCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-bank-line bg-bank-soft px-5 py-3.5">
              <div>
                <div className="text-[14px] font-semibold text-bank-ink">{inv.buyer}</div>
                <div className="font-mono text-[12px] text-bank-muted">{inv.ref}</div>
              </div>
              <StageBadge stage={inv.stage} label={t.invoices.statuses[inv.stage]} />
            </div>

            <div className="space-y-3 px-5 py-5">
              {(() => {
                const advance = Math.round(inv.amount * inv.advanceRate);
                const fee = Math.round(inv.amount * 0.03);
                const net = advance - fee;
                const rows: [string, string, string?][] = [
                  [t.fin.faceValue, usd(inv.amount)],
                  [`${t.fin.advanceRate} · ${(inv.advanceRate * 100).toFixed(0)}%`, usd(advance)],
                  [t.fin.fee, `−${usd(fee)}`, "fee"],
                ];
                return (
                  <>
                    {rows.map(([label, val, kind]) => (
                      <div key={label} className="flex items-center justify-between">
                        <span className="text-[14px] text-bank-muted">{label}</span>
                        <span className={`tnum text-[14.5px] font-medium ${kind === "fee" ? "text-bank-muted" : "text-bank-ink"}`}>{val}</span>
                      </div>
                    ))}
                    <div className="my-1 border-t border-dashed border-bank-line" />
                    <div className="flex items-center justify-between">
                      <span className="text-[15px] font-semibold text-bank-ink">{t.fin.net}</span>
                      <span className="tnum text-[24px] font-semibold text-bank-mint">{usd(net)}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[13px] text-bank-muted">
                      <Clock className="size-4 text-bank-blue" /> {t.fin.arrives} — <span className="text-bank-ink">{t.fin.arrivesVal}</span>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="flex items-center gap-2 border-t border-bank-line bg-bank-soft px-5 py-3 text-[12.5px] text-bank-muted">
              <Shield className="size-4 text-bank-mint" /> {t.fin.noFee}
            </div>
          </BankCard>

          <div className="flex gap-3">
            <BankButton variant="secondary" className="flex-1" onClick={() => setSelectedId(undefined)}>{t.common.cancel}</BankButton>
            <BankButton className="flex-[2]" onClick={() => setDone(true)}>
              <Check className="size-4" /> {t.fin.confirm}
            </BankButton>
          </div>
        </>
      )}
    </div>
  );
}
