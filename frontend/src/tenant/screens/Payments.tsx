import { useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight, Copy, Download, Loader2, Send, X } from "lucide-react";
import { BankButton, BankCard, Modal } from "../components/bank";
import { getTenant } from "../../dashboard/data/mock";
import { getConversions, getPayouts, listInvoices } from "../../dashboard/data/api";
import { useAsync } from "../../dashboard/data/useApi";
import { dateShort, usd } from "../../dashboard/lib/format";
import { fmtNum } from "../../lib/format";
import { useLang } from "../i18n";
import type { Dict } from "../i18n";

interface Row {
  id: string; date: string; description: string; counterparty: string;
  amount: number; status: "completed" | "pending"; kind?: "payout" | "convert"; balance?: number;
}

export function Payments({ tenantId }: { tenantId: string }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const [selected, setSelected] = useState<Row | null>(null);
  const { data, loading } = useAsync(() => listInvoices({ creditor: tenant.name }));
  const { data: payoutData } = useAsync(() => getPayouts(tenant.name));
  const { data: convData } = useAsync(() => getConversions(tenant.name));
  const mine = data?.results ?? [];
  const payouts = payoutData?.payouts ?? [];
  const convs = convData?.conversions ?? [];

  // Derive bank-style transactions from invoices + payouts.
  const rows: Row[] = [];
  mine.forEach((i) => {
    const face = Number(i.amount);
    const adv = Number(i.financed_amount ?? face * Number(i.advance_rate));
    const holdback = Math.max(0, face - adv);
    if (["financed", "settled"].includes(i.status)) {
      rows.push({ id: i.id + "-a", date: i.created_at, description: `${t.payx.earlyPayment} · ${i.reference}`, counterparty: "zetlar advance", amount: adv, status: "completed" });
      rows.push({ id: i.id + "-f", date: i.created_at, description: `${t.payx.financingFee} · ${i.reference}`, counterparty: "zetlar", amount: -Math.round(face * 0.03), status: "completed" });
    }
    // The reserve (face − advance) is the exporter's money, held back until the buyer pays.
    if (i.status === "financed") rows.push({ id: i.id + "-r", date: i.due_date ?? i.created_at, description: `${t.pay.reservePending} · ${i.debtor_name}`, counterparty: i.debtor_name, amount: holdback, status: "pending" });
    if (i.status === "settled") rows.push({ id: i.id + "-r", date: i.created_at, description: `${t.pay.reserveReleased} · ${i.debtor_name}`, counterparty: i.debtor_name, amount: holdback, status: "completed" });
  });
  payouts.forEach((p) => {
    rows.push({ id: "po-" + p.id, date: p.created_at, description: `${t.payx.bankTransfer} · ${p.institution || "SPEI"}`, counterparty: p.spei_ref, amount: -Number(p.amount), status: "completed", kind: "payout" });
  });
  convs.forEach((c) => {
    rows.push({ id: "cv-" + c.id, date: c.created_at, description: `${t.payx.conversion.replace("{mxn}", fmtNum(Number(c.mxn_amount), 2))}`, counterparty: `AMM · ${c.rate} MXN/USD`, amount: -Number(c.usd_amount), status: "completed", kind: "convert" });
  });

  // Running balance over completed cash movements (oldest → newest), then show newest first.
  rows.sort((a, b) => (a.date < b.date ? -1 : 1));
  let running = 0;
  for (const r of rows) {
    if (r.status === "completed") running += r.amount;
    r.balance = running;
  }
  rows.reverse();

  const exportCsv = () => {
    const data = [[t.payx.csvDate, t.payx.csvDescription, t.payx.csvCounterparty, t.payx.csvAmount, t.payx.csvStatus], ...rows.map((r) => [r.date.slice(0, 10), r.description, r.counterparty, String(r.amount), r.status])];
    const csv = data.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `zetlar-statement-${tenantId}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-[27px] font-medium tracking-tight text-bank-ink">{t.pay.title}</h1>
          <p className="text-[14px] text-bank-muted">{t.pay.incoming}</p>
        </div>
        <BankButton variant="secondary" onClick={exportCsv}><Download className="size-4" /> {t.pay.export}</BankButton>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {tenant.ibans.map((a) => (
          <BankCard key={a.iban} className="p-5">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-bank-soft px-2.5 py-1 text-[12px] font-medium text-bank-ink2">{a.currency}</span>
              <button onClick={() => navigator.clipboard?.writeText(a.iban)} className="text-bank-muted hover:text-bank-ink" aria-label={t.payx.copyIban}><Copy className="size-4" /></button>
            </div>
            <div className="mt-3 text-[12.5px] text-bank-muted">{a.label} · {t.pay.iban}</div>
            <div className="tnum mt-1 font-mono text-[15px] tracking-wide text-bank-ink">{a.iban}</div>
          </BankCard>
        ))}
      </div>

      <BankCard>
        <div className="border-b border-bank-line px-5 py-4"><h3 className="text-[15px] font-semibold tracking-tight text-bank-ink">{t.pay.txns}</h3></div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-12 text-[14px] text-bank-muted"><Loader2 className="size-4 animate-spin" /> {t.states.loading}</div>
        ) : rows.length === 0 ? (
          <div className="px-5 py-12 text-center text-[14px] text-bank-muted">{t.pay.empty}</div>
        ) : (
          <div className="divide-y divide-bank-line">
            {rows.map((tx) => {
              const positive = tx.amount > 0;
              const Icon = tx.kind === "convert" ? ArrowLeftRight : tx.kind === "payout" ? Send : positive ? ArrowDownLeft : ArrowUpRight;
              const avatar = tx.kind === "convert" ? "bg-bank-bluebg text-bank-blue" : tx.kind === "payout" ? "bg-bank-navybg text-bank-navy" : positive ? "bg-bank-mintbg text-bank-mint" : "bg-bank-dangerbg text-bank-danger";
              return (
                <button key={tx.id} onClick={() => setSelected(tx)} className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-bank-soft">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${avatar}`}><Icon className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-bank-ink">{tx.description}</div>
                    <div className="font-mono text-[11.5px] text-bank-muted">{dateShort(tx.date)} · {tx.counterparty}</div>
                  </div>
                  <div className="text-right">
                    <div className={`tnum text-[14.5px] font-semibold ${positive ? "text-bank-mint" : "text-bank-danger"}`}>{positive ? "+" : "−"}{usd(Math.abs(tx.amount))}</div>
                    {tx.status === "pending"
                      ? <div className="text-[11px] text-bank-amber">{t.pay.pending}</div>
                      : <div className="tnum font-mono text-[11px] text-bank-muted">{t.payx.balance.replace("{amount}", String(usd(tx.balance ?? 0)))}</div>}
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-bank-muted" />
                </button>
              );
            })}
          </div>
        )}
        <div className="border-t border-bank-line bg-bank-soft px-5 py-3 text-[12px] text-bank-muted">{t.pay.railsNote}</div>
      </BankCard>

      {selected && <ReceiptModal row={selected} tenantName={tenant.name} onClose={() => setSelected(null)} />}
    </div>
  );
}

function downloadReceipt(row: Row, tenantName: string, t: Dict) {
  const lines = [
    t.payx.receiptHeader,
    "",
    `${t.payx.rConcept}      ${row.description}`,
    `${t.payx.rCounterparty}   ${row.counterparty}`,
    `${t.payx.rValueDate}   ${row.date.slice(0, 10)}`,
    `${t.payx.rAmount}         ${row.amount > 0 ? "+" : "−"}${usd(Math.abs(row.amount))}`,
    `${t.payx.rStatus}        ${row.status === "pending" ? t.payx.statusPending : t.payx.statusCompleted}`,
    row.balance != null ? `${t.payx.rBalanceAfter} ${usd(row.balance)}` : "",
    `${t.payx.rBeneficiary}  ${tenantName}`,
    "",
    t.payx.receiptFooter,
  ].filter(Boolean).join("\n");
  const url = URL.createObjectURL(new Blob([lines], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url; a.download = `comprobante-${row.id}.txt`; a.click();
  URL.revokeObjectURL(url);
}

function RRow({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-bank-muted">{k}</span>
      <span className={`truncate text-bank-ink ${mono ? "font-mono tracking-wide" : ""}`}>{v}</span>
    </div>
  );
}

function ReceiptModal({ row, tenantName, onClose }: { row: Row; tenantName: string; onClose: () => void }) {
  const { t } = useLang();
  const positive = row.amount > 0;
  return (
    <Modal onClose={onClose}>
      <div className="w-full max-w-md rounded-xl border border-bank-line bg-bank-surface p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <h2 className="font-serif text-[19px] font-medium text-bank-ink">{t.payx.modalTitle}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-bank-muted hover:bg-bank-soft hover:text-bank-ink"><X className="size-4" /></button>
        </div>
        <div className="mt-5 grid place-items-center gap-1 py-2 text-center">
          <div className={`tnum font-serif text-[34px] font-medium ${positive ? "text-bank-mint" : "text-bank-danger"}`}>{positive ? "+" : "−"}{usd(Math.abs(row.amount))}</div>
          <div className="text-[13px] text-bank-muted">{row.description}</div>
        </div>
        <div className="mt-4 space-y-2 border-t border-bank-line pt-4 text-[13px]">
          <RRow k={t.payx.mCounterparty} v={row.counterparty} />
          <RRow k={t.payx.mValueDate} v={row.date.slice(0, 10)} mono />
          <RRow k={t.payx.mStatus} v={row.status === "pending" ? t.payx.statusPending : t.payx.statusCompleted} />
          {row.balance != null && <RRow k={t.payx.mBalanceAfter} v={usd(row.balance)} mono />}
          <RRow k={t.payx.mBeneficiary} v={tenantName} />
        </div>
        <BankButton variant="secondary" onClick={() => downloadReceipt(row, tenantName, t)} className="mt-5 w-full">
          <Download className="size-4" /> {t.payx.downloadReceipt}
        </BankButton>
      </div>
    </Modal>
  );
}
