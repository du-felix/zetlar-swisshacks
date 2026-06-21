import { useEffect, useState } from "react";
import { ArrowLeftRight, ArrowUpRight, Banknote, ChevronRight, Clock, Loader2, Plug, Send, ShieldCheck, X, Zap } from "lucide-react";
import { BankButton, BankCard, Modal } from "../components/bank";
import { getTenant } from "../../dashboard/data/mock";
import { convertCurrency, createPayout, getBalance, getBankAccounts, getFxQuote, listInvoices, type BankAccount, type FxQuote } from "../../dashboard/data/api";
import { useAsync } from "../../dashboard/data/useApi";
import { usd } from "../../dashboard/lib/format";
import { fmtNum } from "../../lib/format";
import { useLang } from "../i18n";
import { useTenantTasks, type TaskKind } from "../lib/tasks";
import type { TenantRoute } from "../TenantApp";

const TASK_META: Record<TaskKind, { Icon: typeof Plug; cls: string }> = {
  connect: { Icon: Plug, cls: "bg-bank-bluebg text-bank-blue" },
  kyc: { Icon: ShieldCheck, cls: "bg-bank-amberbg text-bank-amber" },
  finance: { Icon: ArrowUpRight, cls: "bg-bank-bronzebg text-bank-bronze" },
  withdraw: { Icon: Send, cls: "bg-bank-navybg text-bank-navy" },
  due: { Icon: Clock, cls: "bg-bank-amberbg text-bank-amber" },
};

export function Home({ tenantId, go }: { tenantId: string; go: (r: TenantRoute, opts?: { invoiceId?: string }) => void }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const { data, loading } = useAsync(() => listInvoices({ creditor: tenant.name }));
  const { data: bal, refetch: refetchBal } = useAsync(() => getBalance(tenant.name));
  const { data: acctData } = useAsync(() => getBankAccounts(tenantId));
  const accounts = acctData?.accounts ?? [];
  const mine = data?.results ?? [];
  const [withdraw, setWithdraw] = useState(false);
  const [convert, setConvert] = useState(false);
  const { tasks } = useTenantTasks(tenantId, tenant.name);
  const mxnAvail = bal ? Number(bal.mxn_available) : 0;

  const advances = mine.filter((i) => ["financed", "settled"].includes(i.status));
  const available = bal ? Number(bal.available) : 0;
  const inTransit = bal ? Number(bal.in_transit) : 0;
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
                {!bal ? <Loader2 className="size-7 animate-spin text-bank-muted" /> : usd(available)}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-bank-muted">
                <span className="flex items-center gap-2">
                  <Clock className="size-4 text-bank-bronze" />
                  <span className="tnum font-medium text-bank-ink">{usd(inTransit)}</span> {t.home.inTransit.toLowerCase()}
                </span>
                {mxnAvail > 0 && (
                  <span className="flex items-center gap-1.5 border-l border-bank-line pl-4">
                    <span className="tnum font-medium text-bank-ink">{fmtNum(mxnAvail)}</span> {t.homex.inMxn}
                  </span>
                )}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <BankButton onClick={() => setWithdraw(true)} disabled={available <= 0} className="px-4 py-2.5 text-[13.5px]">
                  <Send className="size-4" /> {t.homex.transferToBank}
                </BankButton>
                <BankButton variant="secondary" onClick={() => setConvert(true)} disabled={available <= 0} className="px-4 py-2.5 text-[13.5px]">
                  <ArrowLeftRight className="size-4" /> {t.homex.convertToMxn}
                </BankButton>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {(accounts.length ? accounts : []).map((a) => (
                <div key={a.id} className="rounded-xl border border-bank-line bg-bank-soft px-3.5 py-2.5">
                  <div className="text-[11px] text-bank-muted">{a.institution} · {a.currency}</div>
                  <div className="tnum mt-0.5 font-mono text-[12px] text-bank-ink">{a.identifier_kind} …{a.clabe.slice(-6)}</div>
                </div>
              ))}
              {!accounts.length && tenant.ibans.map((a) => (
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

      {tasks.length > 0 && (
        <BankCard>
          <div className="flex items-center justify-between border-b border-bank-line px-5 py-4">
            <h3 className="text-[15px] font-semibold tracking-tight text-bank-ink">{t.homex.pending}</h3>
            <span className="rounded-full bg-bank-bronzebg px-2 py-0.5 text-[12px] font-medium text-bank-bronze">{tasks.length}</span>
          </div>
          <div className="divide-y divide-bank-line">
            {tasks.map((task) => {
              const { Icon, cls } = TASK_META[task.kind];
              return (
                <button key={task.id} onClick={() => { if (task.kind === "withdraw") setWithdraw(true); else go(task.route); }}
                  className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-bank-soft">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${cls}`}><Icon className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium text-bank-ink">{task.title}</div>
                    <div className="text-[12.5px] text-bank-muted">{task.sub}</div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-bank-muted" />
                </button>
              );
            })}
          </div>
        </BankCard>
      )}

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
                  <div className="truncate text-[14px] font-medium text-bank-ink">{t.homex.earlyPaymentPrefix}{i.reference}</div>
                  <div className="text-[12.5px] text-bank-muted">{i.debtor_name}</div>
                </div>
                <div className="tnum text-right text-[14px] font-semibold text-bank-mint">+{usd(Number(i.financed_amount ?? Number(i.amount) * Number(i.advance_rate)))}</div>
              </button>
            ))}
          </div>
        )}
      </BankCard>

      {withdraw && (
        <WithdrawModal
          creditorName={tenant.name}
          available={available}
          accounts={accounts}
          onClose={() => setWithdraw(false)}
          onDone={() => refetchBal()}
        />
      )}

      {convert && (
        <ConvertModal
          creditorName={tenant.name}
          available={available}
          onClose={() => setConvert(false)}
          onDone={() => refetchBal()}
        />
      )}
    </div>
  );
}

function ConvertModal({
  creditorName, available, onClose, onDone,
}: {
  creditorName: string;
  available: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useLang();
  const [amount, setAmount] = useState(String(Math.round(available)));
  const [quote, setQuote] = useState<FxQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ mxn: string; rate: string } | null>(null);
  const [err, setErr] = useState("");
  const n = Number(amount);

  useEffect(() => {
    if (!(n > 0)) { setQuote(null); return; }
    let alive = true;
    const id = setTimeout(() => { getFxQuote(n).then((q) => { if (alive) setQuote(q); }).catch(() => {}); }, 250);
    return () => { alive = false; clearTimeout(id); };
  }, [n]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await convertCurrency(creditorName, String(n));
      setDone({ mxn: r.conversion.mxn_amount, rate: r.conversion.rate });
      onDone();
    } catch { setErr(t.homex.convertError); }
    finally { setBusy(false); }
  }

  return (
    <Modal onClose={onClose}>
      <div className="w-full max-w-md rounded-xl border border-bank-line bg-bank-surface p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <h2 className="font-serif text-[19px] font-medium text-bank-ink">{t.homex.convertTitle}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-bank-muted hover:bg-bank-soft hover:text-bank-ink"><X className="size-4" /></button>
        </div>

        {done ? (
          <div className="mt-6 grid place-items-center gap-2 py-4 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-bank-mintbg text-bank-mint"><ArrowLeftRight className="size-7" /></span>
            <div className="tnum font-serif text-[28px] font-medium text-bank-ink">{fmtNum(Number(done.mxn), 2)} <span className="text-[18px] text-bank-muted">MXN</span></div>
            <div className="text-[13px] text-bank-muted">{t.homex.convertRateLine.replace("{rate}", String(done.rate))}</div>
            <BankButton onClick={onClose} className="mt-2 w-full">{t.homex.done}</BankButton>
          </div>
        ) : (
          <form className="mt-5 space-y-3" onSubmit={submit}>
            <label className="block">
              <span className="mb-1 block text-[12.5px] font-medium text-bank-ink">{t.homex.amountUsd}</span>
              <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                inputMode="decimal" className="w-full rounded-md border border-bank-line bg-bank-surface px-3 py-2 font-mono text-[15px] text-bank-ink outline-none focus:border-bank-navy" />
              <div className="mt-1 flex items-center justify-between text-[11.5px] text-bank-muted">
                <span>{t.homex.available} {usd(available)}</span>
                <button type="button" onClick={() => setAmount(String(Math.round(available)))} className="font-medium text-bank-bronze hover:underline">{t.homex.all}</button>
              </div>
            </label>
            {quote && n > 0 && (
              <div className="space-y-1.5 rounded-lg border border-bank-line bg-bank-soft px-3.5 py-3 text-[13px]">
                <div className="flex items-center justify-between"><span className="text-bank-muted">{t.homex.youReceive}</span><span className="tnum font-semibold text-bank-ink">{usd(Number(quote.our_mxn_out))} MXN</span></div>
                <div className="flex items-center justify-between"><span className="text-bank-muted">{t.homex.exchangeRate}</span><span className="tnum font-mono text-bank-ink">{quote.our_rate} <span className="text-bank-muted">({quote.our_fee_pct}%)</span></span></div>
                <div className="flex items-center justify-between border-t border-bank-line pt-1.5"><span className="text-bank-mint">{t.homex.saveVsBank}</span><span className="tnum font-semibold text-bank-mint">+{usd(Number(quote.you_keep_extra_mxn))} MXN</span></div>
              </div>
            )}
            {err && <p className="text-[12.5px] text-bank-danger">{err}</p>}
            <BankButton type="submit" disabled={busy || !(n > 0) || n > available} className="mt-1 w-full">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowLeftRight className="size-4" />} {t.homex.convert}
            </BankButton>
            <p className="text-center text-[11px] text-bank-muted">{t.homex.convertFootnote}</p>
          </form>
        )}
      </div>
    </Modal>
  );
}

function WithdrawModal({
  creditorName, available, accounts, onClose, onDone,
}: {
  creditorName: string;
  available: number;
  accounts: BankAccount[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useLang();
  const [amount, setAmount] = useState(String(Math.round(available)));
  const [acctId, setAcctId] = useState(accounts[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ spei_ref: string; amount: string } | null>(null);
  const [err, setErr] = useState("");
  const acct = accounts.find((a) => a.id === acctId);
  const n = Number(amount);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await createPayout({
        creditor_name: creditorName, amount: String(n),
        clabe: acct?.clabe, institution: acct?.institution, currency: "USD",
      });
      setDone({ spei_ref: r.payout.spei_ref, amount: r.payout.amount });
      onDone();
    } catch {
      setErr(t.homex.withdrawError);
    } finally { setBusy(false); }
  }

  return (
    <Modal onClose={onClose}>
      <div className="w-full max-w-md rounded-xl border border-bank-line bg-bank-surface p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <h2 className="font-serif text-[19px] font-medium text-bank-ink">{t.homex.transferToBank}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-bank-muted hover:bg-bank-soft hover:text-bank-ink"><X className="size-4" /></button>
        </div>

        {done ? (
          <div className="mt-6 grid place-items-center gap-3 py-4 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-bank-mintbg text-bank-mint"><Send className="size-7" /></span>
            <div className="font-serif text-[28px] font-medium text-bank-ink">{usd(Number(done.amount))}</div>
            <div className="text-[13px] text-bank-muted">{t.homex.sentBySpei.replace("{institution}", String(acct?.institution ?? ""))}</div>
            <div className="font-mono text-[11.5px] text-bank-muted">Ref. {done.spei_ref}</div>
            <BankButton onClick={onClose} className="mt-2 w-full">{t.homex.done}</BankButton>
          </div>
        ) : (
          <form className="mt-5 space-y-3" onSubmit={submit}>
            <label className="block">
              <span className="mb-1 block text-[12.5px] font-medium text-bank-ink">{t.homex.amountUsd}</span>
              <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                inputMode="decimal" className="w-full rounded-md border border-bank-line bg-bank-surface px-3 py-2 font-mono text-[15px] text-bank-ink outline-none focus:border-bank-navy" />
              <div className="mt-1 flex items-center justify-between text-[11.5px] text-bank-muted">
                <span>{t.homex.available} {usd(available)}</span>
                <button type="button" onClick={() => setAmount(String(Math.round(available)))} className="font-medium text-bank-bronze hover:underline">{t.homex.all}</button>
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-[12.5px] font-medium text-bank-ink">{t.homex.toYourAccount}</span>
              <select value={acctId} onChange={(e) => setAcctId(e.target.value)} className="w-full rounded-md border border-bank-line bg-bank-surface px-3 py-2 text-[14px] text-bank-ink outline-none focus:border-bank-navy">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.institution} · {a.currency} · {a.identifier_kind} …{a.clabe.slice(-4)}</option>)}
              </select>
            </label>
            {err && <p className="text-[12.5px] text-bank-danger">{err}</p>}
            <BankButton type="submit" disabled={busy || n <= 0 || n > available} className="mt-1 w-full">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {t.homex.transfer} {n > 0 ? usd(n) : ""}
            </BankButton>
            <p className="text-center text-[11px] text-bank-muted">{t.homex.withdrawFootnote}</p>
          </form>
        )}
      </div>
    </Modal>
  );
}
