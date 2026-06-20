import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Check, ChevronLeft, CircleCheck, Clock, Loader2, Lock, Shield } from "lucide-react";
import { BankButton, BankCard } from "../components/bank";
import { getTenant } from "../../dashboard/data/mock";
import { financeInvoice, listInvoices, underwrite, type ApiInvoice, type FinanceResult, type UnderwriteResult } from "../../dashboard/data/api";
import { useAsync } from "../../dashboard/data/useApi";
import { usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";
import type { TenantRoute } from "../TenantApp";

export function Financing({ tenantId, initialInvoiceId, go }: { tenantId: string; initialInvoiceId?: string; go: (r: TenantRoute) => void }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const { data, loading, error } = useAsync(() => listInvoices({ creditor: tenant.name, status: "draft" }));
  const eligible = data?.results ?? [];

  const [selected, setSelected] = useState<ApiInvoice | null>(null);
  const [offer, setOffer] = useState<UnderwriteResult | null>(null);
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [financing, setFinancing] = useState(false);
  const [done, setDone] = useState<FinanceResult | null>(null);
  const [financeError, setFinanceError] = useState<string | null>(null);

  // Preselect from My Invoices deep-link.
  useEffect(() => {
    if (initialInvoiceId && data && !selected) {
      const found = data.results.find((i) => String(i.id) === initialInvoiceId);
      if (found) setSelected(found);
    }
  }, [initialInvoiceId, data, selected]);

  // Run the real underwriting pipeline when an invoice is chosen.
  useEffect(() => {
    if (!selected) { setOffer(null); return; }
    setOfferLoading(true); setOfferError(null); setOffer(null);
    underwrite(selected.id)
      .then(setOffer)
      .catch((e) => setOfferError(e?.message ?? "Underwriting failed"))
      .finally(() => setOfferLoading(false));
  }, [selected]);

  const confirm = async () => {
    if (!selected) return;
    setFinancing(true); setFinanceError(null);
    try {
      const res = await financeInvoice(selected.id, "USD");
      setDone(res);
    } catch (e) {
      setFinanceError(e instanceof Error ? e.message : "Financing failed");
    } finally {
      setFinancing(false);
    }
  };

  if (done) {
    const net = Number(done.principal_usd);
    const doneHoldback = Math.max(0, Number(done.invoice.amount) - net);
    return (
      <div className="mx-auto max-w-lg py-6">
        <BankCard className="p-8 text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-bank-mintbg text-bank-mint"><CircleCheck className="size-9" /></span>
          <h1 className="mt-5 text-[22px] font-semibold text-bank-ink">{t.fin.confirmed}</h1>
          <p className="mt-2 text-[14px] text-bank-muted">{t.fin.confirmedSub}</p>
          <div className="tnum mt-5 text-[34px] font-semibold text-bank-ink">+{usd(net)}</div>
          <div className="mt-1 text-[13px] text-bank-muted">{done.invoice.reference} · {done.invoice.debtor_name}</div>
          {doneHoldback > 0 && (
            <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-bank-soft px-3 py-2 text-[12.5px] text-bank-muted">
              <Lock className="size-3.5" /> {t.fin.confirmedReserve.replace("{amount}", usd(doneHoldback)).replace("{buyer}", done.invoice.debtor_name)}
            </div>
          )}
          {done.loan?.tx_hash && (
            <a href={done.loan.explorer_url} target="_blank" rel="noreferrer" className="mt-1 inline-block font-mono text-[11px] text-bank-mint underline">
              settled on XRPL · tx {done.loan.tx_hash.slice(0, 10)}…
            </a>
          )}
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
        <p className="text-[14px] text-bank-muted">{selected ? t.fin.offer : t.fin.pick}</p>
      </div>

      {!selected ? (
        loading ? (
          <BankCard className="flex items-center justify-center gap-2 px-5 py-14 text-[14px] text-bank-muted"><Loader2 className="size-4 animate-spin" /> {t.states.loading}</BankCard>
        ) : error ? (
          <BankCard className="px-5 py-12 text-center text-[14px] text-bank-danger">{t.states.error}</BankCard>
        ) : eligible.length === 0 ? (
          <BankCard className="px-5 py-12 text-center text-[14px] text-bank-muted">{t.fin.none}</BankCard>
        ) : (
          <BankCard>
            <div className="divide-y divide-bank-line">
              {eligible.map((e) => (
                <button key={e.id} onClick={() => setSelected(e)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-bank-soft">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium text-bank-ink">{e.debtor_name}</div>
                    <div className="font-mono text-[12px] text-bank-muted">{e.reference}</div>
                  </div>
                  <div className="tnum w-28 text-right text-[15px] font-semibold text-bank-ink">{usd(Number(e.amount))}</div>
                  <ArrowRight className="size-4 text-bank-muted" />
                </button>
              ))}
            </div>
          </BankCard>
        )
      ) : (
        <>
          <button onClick={() => setSelected(null)} className="flex items-center gap-1 text-[13px] font-medium text-bank-muted hover:text-bank-ink"><ChevronLeft className="size-4" /> {t.fin.pick}</button>

          <BankCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-bank-line bg-bank-soft px-5 py-3.5">
              <div>
                <div className="text-[14px] font-semibold text-bank-ink">{selected.debtor_name}</div>
                <div className="font-mono text-[12px] text-bank-muted">{selected.reference}</div>
              </div>
            </div>

            {offerLoading ? (
              <div className="flex items-center justify-center gap-2 px-5 py-12 text-[14px] text-bank-muted"><Loader2 className="size-4 animate-spin" /> Underwriting…</div>
            ) : offerError ? (
              <div className="flex flex-col items-center gap-2 px-5 py-10 text-center"><AlertCircle className="size-6 text-bank-danger" /><p className="text-[14px] text-bank-muted">{offerError}</p></div>
            ) : offer && (() => {
              const face = Number(selected.amount);
              const rate = offer.advance_rate || Number(selected.advance_rate);
              const advance = Math.round(face * rate);
              const fee = Math.round(face * 0.03);
              const netAmt = advance - fee;
              const holdback = Math.max(0, face - advance);
              const total = face - fee;
              const ok = offer.decision === "APPROVE" && offer.fundable;
              return (
                <div className="space-y-3 px-5 py-5">
                  {!ok && (
                    <div className="mb-1 flex items-start gap-2 rounded-lg bg-bank-amberbg px-3 py-2 text-[13px] text-bank-amber">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      <span>{offer.reasons?.[0] ?? "This invoice needs manual review before financing."}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] text-bank-muted">{t.fin.faceValue}</span>
                    <span className="tnum text-[14.5px] font-medium text-bank-ink">{usd(face)}</span>
                  </div>

                  {/* Now — what lands in minutes */}
                  <div className="pt-1 text-[11.5px] font-semibold uppercase tracking-wide text-bank-muted">{t.fin.nowLabel}</div>
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] text-bank-muted">{t.fin.advanceRate} · {(rate * 100).toFixed(0)}%</span>
                    <span className="tnum text-[14.5px] font-medium text-bank-ink">{usd(advance)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] text-bank-muted">{t.fin.fee}</span>
                    <span className="tnum text-[14.5px] font-medium text-bank-muted">−{usd(fee)}</span>
                  </div>
                  <div className="my-1 border-t border-dashed border-bank-line" />
                  <div className="flex items-center justify-between">
                    <span className="text-[15px] font-semibold text-bank-ink">{t.fin.youGetNow}</span>
                    <span className="tnum text-[24px] font-semibold text-bank-mint">{usd(netAmt)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[13px] text-bank-muted"><Clock className="size-4 text-bank-blue" /> {t.fin.arrives} — <span className="text-bank-ink">{t.fin.arrivesVal}</span></div>

                  {/* Later — the reserve, released when the buyer pays */}
                  <div className="mt-2 rounded-lg bg-bank-soft px-3.5 py-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[14px] text-bank-ink2"><Lock className="size-3.5 text-bank-muted" /> {t.fin.reserveReleased}</span>
                      <span className="tnum text-[14.5px] font-medium text-bank-ink">{usd(holdback)}</span>
                    </div>
                    <div className="mt-1 text-[12px] text-bank-muted">{t.fin.reserveSub.replace("{buyer}", selected.debtor_name)}</div>
                  </div>
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-[14px] font-medium text-bank-ink">{t.fin.totalReceive}</span>
                    <span className="tnum text-[15px] font-semibold text-bank-ink">{usd(total)}</span>
                  </div>
                  <p className="text-[12px] leading-relaxed text-bank-muted">{t.fin.reserveExplainer}</p>
                  {financeError && <div className="rounded-lg bg-bank-dangerbg px-3 py-2 text-[13px] text-bank-danger">{financeError}</div>}
                </div>
              );
            })()}

            <div className="flex items-center gap-2 border-t border-bank-line bg-bank-soft px-5 py-3 text-[12.5px] text-bank-muted"><Shield className="size-4 text-bank-mint" /> {t.fin.noFee}</div>
          </BankCard>

          {offer && offer.decision === "APPROVE" && offer.fundable && (
            <div className="flex gap-3">
              <BankButton variant="secondary" className="flex-1" onClick={() => setSelected(null)} disabled={financing}>{t.common.cancel}</BankButton>
              <BankButton className="flex-[2]" onClick={confirm} disabled={financing}>
                {financing ? <><Loader2 className="size-4 animate-spin" /> {t.create.creating}</> : <><Check className="size-4" /> {t.fin.confirm}</>}
              </BankButton>
            </div>
          )}
        </>
      )}
    </div>
  );
}
