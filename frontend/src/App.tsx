import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Building2,
  Clock,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  api,
  type Invoice,
  type FinanceResult,
  type RiskAssessment,
  type AssessResult,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { RiskPanel } from "@/components/RiskPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";

const usd = (value: string | number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(Number(value));

const explorerUrl = (hash: string) =>
  `https://devnet.xrpl.org/transactions/${hash}`;

const shortHash = (h: string) =>
  h.length > 18 ? `${h.slice(0, 10)}…${h.slice(-6)}` : h;
const shortAddr = (a: string) =>
  a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function StatusBadge({ status }: { status: Invoice["status"] }) {
  if (status === "financed")
    return (
      <Badge variant="success">
        <BadgeCheck data-icon="inline-start" />
        Paid
      </Badge>
    );
  if (status === "settled") return <Badge variant="outline">Settled</Badge>;
  if (status === "cancelled") return <Badge variant="outline">Cancelled</Badge>;
  return <Badge variant="secondary">Outstanding</Badge>;
}

function Stat({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-5" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm text-muted-foreground">{label}</span>
          <span
            className={cn(
              "text-xl font-semibold tabular-nums",
              accent && "text-success",
            )}
          >
            {value}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function InvoiceCard({
  invoice,
  result,
  assessment,
  pending,
  onFinance,
  onRiskUpdated,
}: {
  invoice: Invoice;
  result?: FinanceResult;
  assessment?: RiskAssessment;
  pending: boolean;
  onFinance: (id: number) => void;
  onRiskUpdated: (result: AssessResult) => void;
}) {
  const amount = Number(invoice.amount);
  const effectiveRate =
    assessment && Number(assessment.recommended_advance_rate) > 0
      ? Number(assessment.recommended_advance_rate)
      : Number(invoice.advance_rate);
  const advance = result ? Number(result.advance_amount) : amount * effectiveRate;
  const fee = amount - advance;
  const feePct = (1 - effectiveRate) * 100;
  const isFinanced = invoice.status === "financed";
  const declined = assessment?.decision === "DECLINE";
  const receiptHash = result?.tx_hash || invoice.financing_tx_hash;
  const dueDate = invoice.due_date
    ? new Date(invoice.due_date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="text-base">
              Invoice {invoice.reference}
            </CardTitle>
            <CardDescription className="flex items-center gap-1.5">
              <Building2 className="size-3.5" />
              {invoice.debtor_name}
              {dueDate && <span>· Net 60, due {dueDate}</span>}
            </CardDescription>
          </div>
          <StatusBadge status={invoice.status} />
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">Invoice amount</span>
            <span className="text-2xl font-semibold tabular-nums">
              {usd(amount)}
            </span>
          </div>
          <div className="flex flex-col gap-1 sm:items-end">
            <span className="text-sm text-muted-foreground">
              {isFinanced
                ? "You received today"
                : declined
                  ? "Eligibility"
                  : "You receive today"}
            </span>
            {declined ? (
              <span className="text-2xl font-semibold tabular-nums text-destructive">
                Not eligible
              </span>
            ) : (
              <span className="text-2xl font-semibold tabular-nums text-success">
                {usd(advance)}
              </span>
            )}
          </div>
        </div>
        {!declined && (
          <p className="text-xs text-muted-foreground">
            Fee {usd(fee)} ({feePct.toFixed(1)}%) · rate set by the risk engine ·
            funds settle in seconds.
          </p>
        )}
        {assessment && !isFinanced && (
          <RiskPanel
            invoiceId={invoice.id}
            assessment={assessment}
            onUpdated={onRiskUpdated}
          />
        )}
      </CardContent>

      <CardFooter>
        {isFinanced ? (
          <div className="flex w-full flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-success">
              <BadgeCheck className="size-4" />
              {usd(advance)} deposited to {invoice.creditor_name} · settled on XRPL
            </div>
            <div className="rounded-lg border bg-muted/40 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <ShieldCheck className="size-4 text-success" />
                  On-chain settlement
                </span>
                {receiptHash && (
                  <a
                    href={result?.explorer_url ?? explorerUrl(receiptHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                  >
                    View on XRPL
                    <ArrowUpRight className="size-3.5" />
                  </a>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5">
                <Detail
                  label="Network"
                  value={`XRPL ${
                    result?.network
                      ? result.network.charAt(0).toUpperCase() +
                        result.network.slice(1)
                      : "Devnet"
                  }`}
                />
                <Detail
                  label="Status"
                  value={<span className="text-success">validated ✓</span>}
                />
                {receiptHash && (
                  <Detail
                    label="Transaction"
                    value={
                      <span className="font-mono text-xs">
                        {shortHash(receiptHash)}
                      </span>
                    }
                  />
                )}
                {result?.ledger_index != null && (
                  <Detail
                    label="Ledger"
                    value={`#${result.ledger_index.toLocaleString()}`}
                  />
                )}
                {result && (
                  <Detail
                    label="From → To"
                    value={
                      <span className="font-mono text-xs">
                        {shortAddr(result.vault_address)} →{" "}
                        {shortAddr(result.supplier_address)}
                      </span>
                    }
                  />
                )}
                {result && (
                  <Detail
                    label="Supplier balance (on-chain)"
                    value={usd(result.supplier_balance_usd)}
                  />
                )}
              </dl>
            </div>
          </div>
        ) : declined ? (
          <Button size="lg" variant="destructive" className="w-full sm:w-auto" disabled>
            <ShieldAlert data-icon="inline-start" />
            Not eligible for financing
          </Button>
        ) : (
          <Button
            size="lg"
            className="w-full sm:w-auto"
            disabled={pending}
            onClick={() => onFinance(invoice.id)}
          >
            {pending ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Zap data-icon="inline-start" />
            )}
            {pending
              ? "Settling on XRPL…"
              : assessment?.decision === "REVIEW"
                ? "Approve & get paid today"
                : "Get paid today"}
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

export default function App() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [results, setResults] = useState<Record<number, FinanceResult>>({});
  const [risk, setRisk] = useState<Record<number, RiskAssessment>>({});

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await api.listInvoices();
        if (!active) return;
        setInvoices(list);
        setLoading(false);

        // Underwrite each invoice. Drafts are (re)assessed so the risk-priced
        // advance rate is synced onto the invoice the finance flow reads.
        const entries = await Promise.all(
          list.map(async (inv) => {
            try {
              if (inv.status === "draft") {
                const res = await api.assessRisk(inv.id);
                return [inv.id, res.assessment, res.advance_rate] as const;
              }
              const a = await api.getRisk(inv.id);
              return [inv.id, a, a.recommended_advance_rate] as const;
            } catch {
              return null;
            }
          }),
        );
        if (!active) return;
        const map: Record<number, RiskAssessment> = {};
        const rates: Record<number, string> = {};
        for (const e of entries) {
          if (e) {
            map[e[0]] = e[1];
            rates[e[0]] = e[2];
          }
        }
        setRisk(map);
        setInvoices((prev) =>
          prev.map((inv) =>
            rates[inv.id] && inv.status === "draft"
              ? { ...inv, advance_rate: rates[inv.id] }
              : inv,
          ),
        );
      } catch (e) {
        if (active) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  function onRiskUpdated(res: AssessResult) {
    const id = res.assessment.invoice;
    setRisk((prev) => ({ ...prev, [id]: res.assessment }));
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === id && inv.status === "draft"
          ? { ...inv, advance_rate: res.advance_rate }
          : inv,
      ),
    );
  }

  async function onFinance(id: number) {
    setPendingId(id);
    setError(null);
    try {
      const result = await api.financeInvoice(id);
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === id ? result.invoice : inv)),
      );
      setResults((prev) => ({ ...prev, [id]: result }));
      toast.success(`${usd(result.advance_amount)} advanced to your account`, {
        description: "Funds settled on the XRP Ledger — final in seconds.",
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error("Financing failed", { description: msg });
    } finally {
      setPendingId(null);
    }
  }

  const drafts = invoices.filter((i) => i.status === "draft");
  const outstanding = drafts.reduce((s, i) => s + Number(i.amount), 0);
  const available = drafts.reduce((s, i) => {
    const a = risk[i.id];
    if (a?.decision === "DECLINE") return s; // ineligible — not available
    const rate =
      a && Number(a.recommended_advance_rate) > 0
        ? Number(a.recommended_advance_rate)
        : Number(i.advance_rate);
    return s + Number(i.amount) * rate;
  }, 0);

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Banknote className="size-4" />
            </div>
            <span className="font-semibold tracking-tight">Float</span>
          </div>
          <div className="flex items-center gap-3">
            <Badge
              variant="outline"
              className="gap-1.5 font-normal text-muted-foreground"
            >
              <span className="inline-block size-1.5 rounded-full bg-success" />
              XRPL · Devnet
            </Badge>
            <div className="flex items-center gap-2">
              <div className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                CR
              </div>
              <span className="hidden text-sm font-medium sm:inline">
                Cascade Robotics
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Get paid today</h1>
          <p className="text-muted-foreground">
            Advance cash against your outstanding invoices — funded in seconds,
            settled on-chain.
          </p>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          {loading ? (
            <>
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </>
          ) : (
            <>
              <Stat icon={Banknote} label="Outstanding" value={usd(outstanding)} />
              <Stat
                icon={Zap}
                label="Available today"
                value={usd(available)}
                accent
              />
              <Stat icon={Clock} label="Avg. wait without Float" value="60 days" />
            </>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-muted-foreground">
            Your invoices
          </h2>
          {loading ? (
            <>
              <Skeleton className="h-44" />
              <Skeleton className="h-44" />
            </>
          ) : invoices.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-muted-foreground">
                No invoices yet.
              </CardContent>
            </Card>
          ) : (
            invoices.map((inv) => (
              <InvoiceCard
                key={inv.id}
                invoice={inv}
                result={results[inv.id]}
                assessment={risk[inv.id]}
                pending={pendingId === inv.id}
                onFinance={onFinance}
                onRiskUpdated={onRiskUpdated}
              />
            ))
          )}
        </div>

        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          Settlement on the XRP Ledger · funds are final in seconds
        </div>
      </main>
      <Toaster />
    </div>
  );
}
