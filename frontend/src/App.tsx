import { useEffect, useState } from "react";
import {
  api,
  type Invoice,
  type InvoiceStatus,
  type FinanceResult,
} from "./lib/api";
import "./App.css";

const money = (value: string | number, currency?: string): string => {
  const n = typeof value === "number" ? value : Number(value);
  const formatted = Number.isFinite(n)
    ? new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(n)
    : String(value);
  return currency ? `${formatted} ${currency}` : formatted;
};

const STATUS_META: Record<
  InvoiceStatus,
  { label: string; tone: "neutral" | "green" | "blue" | "muted" }
> = {
  draft: { label: "Awaiting financing", tone: "neutral" },
  financed: { label: "Financed", tone: "green" },
  settled: { label: "Settled", tone: "blue" },
  cancelled: { label: "Cancelled", tone: "muted" },
};

function StatusBadge({ status }: { status: InvoiceStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  return <span className={`status status-${meta.tone}`}>{meta.label}</span>;
}

function InvoiceRow({
  invoice,
  result,
  financing,
  onFinance,
}: {
  invoice: Invoice;
  result: FinanceResult | undefined;
  financing: boolean;
  onFinance: (id: number) => void;
}) {
  const discount =
    result != null
      ? Number(invoice.amount) - Number(result.advance_amount)
      : null;

  return (
    <div className="invoice">
      <div className="invoice-main">
        <div className="invoice-id">
          <span className="ref">{invoice.reference}</span>
          <StatusBadge status={invoice.status} />
        </div>

        <div className="invoice-parties">
          <div className="party">
            <span className="party-label">Buyer</span>
            <span className="party-name">{invoice.debtor_name}</span>
          </div>
          <div className="party-arrow" aria-hidden="true">
            →
          </div>
          <div className="party">
            <span className="party-label">Supplier</span>
            <span className="party-name">{invoice.creditor_name}</span>
          </div>
        </div>

        <div className="invoice-amount">
          <span className="amount-label">Invoice amount</span>
          <span className="amount-value">
            {money(invoice.amount, invoice.currency)}
          </span>
        </div>

        <div className="invoice-action">
          {invoice.status === "draft" && (
            <button
              className="btn-primary"
              onClick={() => onFinance(invoice.id)}
              disabled={financing}
            >
              {financing ? "Financing…" : "⚡ Get paid now"}
            </button>
          )}
        </div>
      </div>

      {result && (
        <div className="success-panel">
          <div className="success-head">
            <span className="success-check" aria-hidden="true">
              ✓
            </span>
            <span>Supplier paid — settled on the XRP Ledger.</span>
          </div>
          <div className="success-grid">
            <div className="success-item">
              <span className="si-label">Advance paid to supplier</span>
              <span className="si-value accent">
                {money(result.advance_amount, result.currency)}
              </span>
            </div>
            <div className="success-item">
              <span className="si-label">Platform discount kept</span>
              <span className="si-value">
                {discount != null
                  ? money(discount, result.currency)
                  : "—"}
              </span>
            </div>
            <div className="success-item">
              <span className="si-label">Supplier new balance</span>
              <span className="si-value">
                {money(result.supplier_balance_usd, result.currency)}
              </span>
            </div>
          </div>
          <a
            className="explorer-link"
            href={result.explorer_url}
            target="_blank"
            rel="noreferrer"
          >
            View settlement on XRPL ↗
          </a>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [financingId, setFinancingId] = useState<number | null>(null);
  const [results, setResults] = useState<Record<number, FinanceResult>>({});

  useEffect(() => {
    let active = true;
    api
      .listInvoices()
      .then((data) => {
        if (active) setInvoices(data);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function finance(id: number) {
    setFinancingId(id);
    setError(null);
    try {
      const result = await api.financeInvoice(id);
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === id ? result.invoice : inv)),
      );
      setResults((prev) => ({ ...prev, [id]: result }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFinancingId(null);
    }
  }

  return (
    <main className="app">
      <header className="hero">
        <div>
          <h1>Receivables Financing on XRPL</h1>
          <p className="subtitle">
            Get suppliers paid today — settled on-chain.
          </p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="invoices">
        {loading && <p className="muted">Loading invoices…</p>}

        {!loading && invoices.length === 0 && !error && (
          <div className="empty">No receivables yet.</div>
        )}

        {!loading &&
          invoices.map((invoice) => (
            <InvoiceRow
              key={invoice.id}
              invoice={invoice}
              result={results[invoice.id]}
              financing={financingId === invoice.id}
              onFinance={finance}
            />
          ))}
      </section>

      <footer className="muted">
        XRPL Testnet demo · advances settled on-chain in seconds
      </footer>
    </main>
  );
}
