import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { BankButton } from "./bank";
import { createInvoice, type ApiInvoice } from "../../dashboard/data/api";
import { DEMO_BUYERS } from "../../dashboard/data/clients";
import { useLang } from "../i18n";

function defaultDue(): string {
  const d = new Date();
  d.setDate(d.getDate() + 60);
  return d.toISOString().slice(0, 10);
}

export function CreateInvoice({
  creditorName,
  creditorOptions,
  onClose,
  onCreated,
}: {
  creditorName: string;
  /** When provided, the operator can pick which exporter the invoice is for. */
  creditorOptions?: string[];
  onClose: () => void;
  onCreated: (inv: ApiInvoice) => void;
}) {
  const { t } = useLang();
  const [creditor, setCreditor] = useState(creditorName);
  const [buyer, setBuyer] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [due, setDue] = useState(defaultDue());
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = buyer && Number(amount) > 0 && due;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) { setError(t.create.required); return; }
    setBusy(true);
    setError(null);
    try {
      const inv = await createInvoice({
        debtor_name: buyer,
        creditor_name: creditor,
        amount: Number(amount).toFixed(2),
        currency,
        payout_currency: currency === "MXN" ? "MXN" : "USD",
        due_date: due,
        reference: reference || undefined,
      });
      onCreated(inv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const field = "w-full rounded-xl border border-bank-line bg-bank-surface px-3.5 py-2.5 text-[14px] text-bank-ink outline-none transition-colors focus:border-bank-mint focus:ring-2 focus:ring-bank-mint/20";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-bank-ink/35 backdrop-blur-sm" onClick={onClose} />
      <div className="bank relative w-full max-w-md rounded-2xl border border-bank-line bg-bank-surface bank-shadow">
        <div className="flex items-center justify-between border-b border-bank-line px-5 py-4">
          <h2 className="text-[16px] font-semibold text-bank-ink">{t.create.title}</h2>
          <button onClick={onClose} className="text-bank-muted hover:text-bank-ink" aria-label="Close"><X className="size-5" /></button>
        </div>
        <form onSubmit={submit} className="space-y-4 px-5 py-5">
          {creditorOptions && (
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-bank-ink">Exporter</span>
              <select value={creditor} onChange={(e) => setCreditor(e.target.value)} className={field}>
                {creditorOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-bank-ink">{t.create.recipient}</span>
            <select value={buyer} onChange={(e) => setBuyer(e.target.value)} className={field} required>
              <option value="">{t.create.pickRecipient}</option>
              {DEMO_BUYERS.map((b) => <option key={b.name} value={b.name}>{b.name} · {b.rating}</option>)}
            </select>
            <span className="mt-1 block text-[12px] text-bank-muted">{t.create.recipientHint}</span>
          </label>

          <div className="grid grid-cols-[1fr_auto] gap-3">
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-bank-ink">{t.create.amount}</span>
              <input type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="125000.00" className={field} required />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-bank-ink">{t.create.currency}</span>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={field}>
                <option value="USD">USD</option>
                <option value="MXN">MXN</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-bank-ink">{t.create.dueDate}</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={field} required />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-bank-ink">{t.create.reference}</span>
            <input type="text" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="INV-2026-…" className={field} />
          </label>

          {error && <div className="rounded-lg bg-bank-dangerbg px-3 py-2 text-[13px] text-bank-danger">{error}</div>}

          <div className="flex gap-3 pt-1">
            <BankButton variant="secondary" className="flex-1" onClick={onClose}>{t.common.cancel}</BankButton>
            <BankButton type="submit" className="flex-[2]" disabled={busy || !valid}>
              {busy ? <><Loader2 className="size-4 animate-spin" /> {t.create.creating}</> : t.create.submit}
            </BankButton>
          </div>
        </form>
      </div>
    </div>
  );
}
