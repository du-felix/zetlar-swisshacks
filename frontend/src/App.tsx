import { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  Clock,
  Coins,
  Landmark,
  Layers,
  LogOut,
  ShieldCheck,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import {
  api,
  type AssessResult,
  type Exporter,
  type FinanceResult,
  type Invoice,
  type PoolStatus,
  type RiskAssessment,
  type SettleResult,
} from "@/lib/api";
import { fmtNum, fmtUSD } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  clearSession,
  getSessionExporterId,
  setSessionExporterId,
} from "@/lib/session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toaster } from "@/components/ui/sonner";
import { FloatYieldPanel } from "@/components/FloatYieldPanel";
import { FxWidget } from "@/components/FxWidget";
import { InvoiceCard } from "@/components/InvoiceCard";
import { NewInvoiceDialog } from "@/components/NewInvoiceDialog";
import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";
import { PoolPanel } from "@/components/PoolPanel";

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
      <CardContent className="flex items-center gap-4 py-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-5" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm text-muted-foreground">{label}</span>
          <span className={cn("text-xl font-semibold tabular-nums", accent && "text-success")}>
            {value}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Session gate: a brand-new visitor goes through onboarding (signup → KYC →
 * bank); a returning exporter (id cached in localStorage) lands on the dashboard.
 */
export default function App() {
  const [exporterId, setExporterId] = useState<number | null>(getSessionExporterId());

  if (exporterId === null) {
    return (
      <>
        <OnboardingWizard
          onComplete={(e) => {
            setSessionExporterId(e.id);
            setExporterId(e.id);
          }}
        />
        <DemoAccountShortcut
          onPicked={(id) => {
            setSessionExporterId(id);
            setExporterId(id);
          }}
        />
        <Toaster />
      </>
    );
  }

  return (
    <Dashboard
      exporterId={exporterId}
      onSignOut={() => {
        clearSession();
        setExporterId(null);
      }}
    />
  );
}

/** Demo convenience: jump straight to the seeded exporter's populated dashboard. */
function DemoAccountShortcut({ onPicked }: { onPicked: (id: number) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="fixed bottom-4 left-1/2 -translate-x-1/2 text-xs text-muted-foreground underline-offset-4 hover:underline disabled:opacity-50"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const exporters = await api.listExporters();
          const demo =
            exporters.find((e) => e.name.toLowerCase().includes("aguacates")) ??
            exporters.find((e) => e.kyc_status === "verified") ??
            exporters[0];
          if (demo) onPicked(demo.id);
          else toast.error("No demo exporter yet — run seed_demo.");
        } catch {
          toast.error("Could not load the demo account.");
        } finally {
          setBusy(false);
        }
      }}
    >
      Just exploring? Use the demo account →
    </button>
  );
}

function Dashboard({
  exporterId,
  onSignOut,
}: {
  exporterId: number;
  onSignOut: () => void;
}) {
  const [exporter, setExporter] = useState<Exporter | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [risk, setRisk] = useState<Record<number, RiskAssessment>>({});
  const [pool, setPool] = useState<PoolStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [poolLoading, setPoolLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pendingId, setPendingId] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState<"finance" | "settle" | null>(null);
  const [financeResults, setFinanceResults] = useState<Record<number, FinanceResult>>({});
  const [settleResults, setSettleResults] = useState<Record<number, SettleResult>>({});

  const loadPool = useCallback(() => {
    setPoolLoading(true);
    return api
      .poolStatus()
      .then(setPool)
      .catch(() => setPool(null))
      .finally(() => setPoolLoading(false));
  }, []);

  // Underwrite a draft so its risk-priced advance rate is synced onto the invoice
  // the finance flow (and the offer) read. Best-effort.
  const assessOne = useCallback(async (id: number) => {
    try {
      const res = await api.assessRisk(id);
      setRisk((prev) => ({ ...prev, [id]: res.assessment }));
      setInvoices((prev) =>
        prev.map((inv) =>
          inv.id === id && inv.status === "draft" ? { ...inv, advance_rate: res.advance_rate } : inv,
        ),
      );
    } catch {
      /* a risk failure never blocks the UI */
    }
  }, []);

  const loadInvoices = useCallback(async () => {
    const list = await api.listInvoices(exporterId);
    setInvoices(list);
    const entries = await Promise.all(
      list.map(async (inv) => {
        try {
          if (inv.status === "draft") {
            const res = await api.assessRisk(inv.id);
            return { id: inv.id, assessment: res.assessment, rate: res.advance_rate };
          }
          const a = await api.getRisk(inv.id);
          return { id: inv.id, assessment: a, rate: a.recommended_advance_rate };
        } catch {
          return null;
        }
      }),
    );
    const map: Record<number, RiskAssessment> = {};
    const rates: Record<number, string> = {};
    for (const e of entries) {
      if (e) {
        map[e.id] = e.assessment;
        rates[e.id] = e.rate;
      }
    }
    setRisk(map);
    setInvoices((prev) =>
      prev.map((inv) =>
        rates[inv.id] && inv.status === "draft" ? { ...inv, advance_rate: rates[inv.id] } : inv,
      ),
    );
  }, [exporterId]);

  useEffect(() => {
    api.getExporter(exporterId).then(setExporter).catch(() => setExporter(null));
    Promise.all([loadInvoices(), loadPool()])
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [exporterId, loadInvoices, loadPool]);

  function onRiskUpdated(res: AssessResult) {
    const id = res.assessment.invoice;
    setRisk((prev) => ({ ...prev, [id]: res.assessment }));
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === id && inv.status === "draft" ? { ...inv, advance_rate: res.advance_rate } : inv,
      ),
    );
  }

  async function onFinance(id: number) {
    setPendingId(id);
    setPendingAction("finance");
    setError(null);
    try {
      const result = await api.financeInvoice(id);
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? result.invoice : inv)));
      setFinanceResults((prev) => ({ ...prev, [id]: result }));
      const headline =
        result.payout_currency === "MXN"
          ? `${fmtNum(result.payout_amount, 0)} MXN delivered`
          : `${fmtUSD(result.payout_amount)} delivered`;
      toast.success(headline, { description: "Advance funded from the lender pool — final in seconds." });
      loadPool();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error("Financing failed", { description: msg });
    } finally {
      setPendingId(null);
      setPendingAction(null);
    }
  }

  async function onSettle(id: number) {
    setPendingId(id);
    setPendingAction("settle");
    setError(null);
    try {
      const result = await api.settleInvoice(id);
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? result.invoice : inv)));
      setSettleResults((prev) => ({ ...prev, [id]: result }));
      toast.success("Invoice settled", {
        description: "Buyer paid · loan repaid to the pool with yield.",
      });
      loadPool();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error("Settlement failed", { description: msg });
    } finally {
      setPendingId(null);
      setPendingAction(null);
    }
  }

  const drafts = invoices.filter((i) => i.status === "draft");
  const outstanding = drafts.reduce((s, i) => s + Number(i.amount), 0);
  const availableToday = drafts.reduce((s, i) => {
    if (risk[i.id]?.decision === "DECLINE") return s; // ineligible — not available
    return s + Number(i.amount) * Number(i.advance_rate);
  }, 0);
  const fxRate = pool?.fx.mid_price ? Number(pool.fx.mid_price) : null;
  const kycVerified = exporter?.kyc_status === "verified";
  const exporterName = exporter?.name ?? "Your company";

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Banknote className="size-4" />
            </div>
            <span className="font-semibold tracking-tight">Float</span>
            <span className="hidden text-sm text-muted-foreground sm:inline">
              · Mexico → US trade finance
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="gap-1.5 font-normal text-muted-foreground">
              <span className="inline-block size-1.5 rounded-full bg-success" />
              XRPL · Devnet
            </Badge>
            <div className="hidden items-center gap-2 sm:flex">
              <div className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-medium">
                🥑
              </div>
              <span className="max-w-[14rem] truncate text-sm font-medium">{exporterName}</span>
              {kycVerified && (
                <Badge variant="success" className="gap-1">
                  <ShieldCheck className="size-3" />
                  KYC verified ✓
                </Badge>
              )}
            </div>
            <Button variant="ghost" size="icon" onClick={onSignOut} title="Sign out">
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Get paid today — in pesos or dollars
          </h1>
          <p className="text-muted-foreground">
            Advance against your US export invoices — risk-priced, settled on the XRP Ledger in seconds.
          </p>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue="exporter">
          <TabsList>
            <TabsTrigger value="exporter">
              <Wallet className="size-4" />
              Get paid
            </TabsTrigger>
            <TabsTrigger value="pool">
              <Landmark className="size-4" />
              Capital &amp; rails
            </TabsTrigger>
            <TabsTrigger value="fund">
              <Layers className="size-4" />
              Float Yield
            </TabsTrigger>
          </TabsList>

          {/* ---------------- Exporter view ---------------- */}
          <TabsContent value="exporter" className="flex flex-col gap-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {loading ? (
                <>
                  <Skeleton className="h-[72px]" />
                  <Skeleton className="h-[72px]" />
                  <Skeleton className="h-[72px]" />
                  <Skeleton className="h-[72px]" />
                </>
              ) : (
                <>
                  <Stat icon={Banknote} label="Outstanding" value={fmtUSD(outstanding)} />
                  <Stat icon={Zap} label="Available today" value={fmtUSD(availableToday)} accent />
                  <Stat
                    icon={Coins}
                    label="Live USD→MXN"
                    value={fxRate ? `${fxRate.toFixed(2)}` : "—"}
                  />
                  <Stat icon={Clock} label="Wait without Float" value="30–90 days" />
                </>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium text-muted-foreground">Your invoices</h2>
                  <NewInvoiceDialog
                    exporterId={exporterId}
                    creditorName={exporter?.name}
                    onCreated={(inv) => {
                      setInvoices((prev) => [inv, ...prev]);
                      assessOne(inv.id);
                    }}
                  />
                </div>
                {loading ? (
                  <>
                    <Skeleton className="h-52" />
                    <Skeleton className="h-52" />
                  </>
                ) : invoices.length === 0 ? (
                  <Card>
                    <CardContent className="py-10 text-center text-muted-foreground">
                      No invoices yet — submit your first one to get paid today.
                    </CardContent>
                  </Card>
                ) : (
                  invoices.map((inv) => (
                    <InvoiceCard
                      key={inv.id}
                      invoice={inv}
                      financeResult={financeResults[inv.id]}
                      settleResult={settleResults[inv.id]}
                      assessment={risk[inv.id]}
                      pending={pendingId === inv.id ? pendingAction : null}
                      onFinance={onFinance}
                      onSettle={onSettle}
                      onRiskUpdated={onRiskUpdated}
                      onInvoiceUpdated={(updated) => {
                        setInvoices((prev) =>
                          prev.map((i) => (i.id === updated.id ? updated : i)),
                        );
                        loadPool();
                      }}
                    />
                  ))
                )}
              </div>

              <div className="flex flex-col gap-4">
                <FxWidget />
              </div>
            </div>
          </TabsContent>

          {/* ---------------- Capital / DeFi view ---------------- */}
          <TabsContent value="pool">
            <PoolPanel pool={pool} loading={poolLoading} onChanged={loadPool} />
          </TabsContent>

          {/* ---------------- Float Yield (structured product) ---------------- */}
          <TabsContent value="fund">
            <FloatYieldPanel />
          </TabsContent>
        </Tabs>

        <div className="flex items-center justify-center gap-2 pt-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          Underwriting + settlement, FX and lending on the XRP Ledger · XLS-65 vault · XLS-66 lending · AMM
        </div>
      </main>
      <Toaster />
    </div>
  );
}
