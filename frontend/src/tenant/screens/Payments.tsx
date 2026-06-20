import { ArrowDownLeft, ArrowUpRight, Copy, Download } from "lucide-react";
import { BankButton, BankCard } from "../components/bank";
import { getTenant, getTxns } from "../../dashboard/data/mock";
import { dateShort, usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";

export function Payments({ tenantId }: { tenantId: string }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const txns = getTxns(tenantId);

  const exportCsv = () => {
    const rows = [
      ["Date", "Description", "Counterparty", "Currency", "Amount", "Status"],
      ...txns.map((x) => [x.date.slice(0, 10), x.description, x.counterparty, x.currency, String(x.amount), x.status]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `zetlar-statement-${tenantId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-bank-ink">{t.pay.title}</h1>
          <p className="text-[14px] text-bank-muted">{t.pay.incoming}</p>
        </div>
        <BankButton variant="secondary" onClick={exportCsv}>
          <Download className="size-4" /> {t.pay.export}
        </BankButton>
      </div>

      {/* accounts */}
      <div className="grid gap-4 sm:grid-cols-2">
        {tenant.ibans.map((a) => (
          <BankCard key={a.iban} className="p-5">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-bank-soft px-2.5 py-1 text-[12px] font-medium text-bank-ink2">{a.currency}</span>
              <button onClick={() => navigator.clipboard?.writeText(a.iban)} className="text-bank-muted transition-colors hover:text-bank-ink" aria-label="Copy IBAN">
                <Copy className="size-4" />
              </button>
            </div>
            <div className="mt-3 text-[12.5px] text-bank-muted">{a.label} · {t.pay.iban}</div>
            <div className="tnum mt-1 font-mono text-[15px] tracking-wide text-bank-ink">{a.iban}</div>
          </BankCard>
        ))}
      </div>

      {/* transactions */}
      <BankCard>
        <div className="border-b border-bank-line px-5 py-4">
          <h3 className="text-[15px] font-semibold text-bank-ink">{t.pay.txns}</h3>
        </div>
        {txns.length === 0 ? (
          <div className="px-5 py-12 text-center text-[14px] text-bank-muted">—</div>
        ) : (
          <div className="divide-y divide-bank-line">
            {txns.map((tx) => {
              const positive = tx.amount > 0;
              return (
                <div key={tx.id} className="flex items-center gap-4 px-5 py-3.5">
                  <span className={`grid size-9 place-items-center rounded-full ${positive ? "bg-bank-mintbg text-bank-mint" : "bg-bank-soft text-bank-muted"}`}>
                    {positive ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-bank-ink">{tx.description}</div>
                    <div className="text-[12.5px] text-bank-muted">{tx.counterparty} · {dateShort(tx.date)}</div>
                  </div>
                  <div className="text-right">
                    <div className={`tnum text-[14.5px] font-semibold ${positive ? "text-bank-mint" : "text-bank-ink"}`}>
                      {positive ? "+" : "−"}{usd(Math.abs(tx.amount))}
                    </div>
                    <div className={`text-[11px] ${tx.status === "pending" ? "text-bank-amber" : "text-bank-muted"}`}>
                      {tx.status === "pending" ? t.pay.pending : t.pay.completed}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="border-t border-bank-line bg-bank-soft px-5 py-3 text-[12px] text-bank-muted">{t.pay.railsNote}</div>
      </BankCard>
    </div>
  );
}
