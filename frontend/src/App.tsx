import { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  Bot,
  Clock,
  Coins,
  Landmark,
  ShieldCheck,
  Wallet,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import {
  api,
  type AgentStatus,
  type AssessResult,
  type FinanceResult,
  type Invoice,
  type PoolStatus,
  type RiskAssessment,
  type SettleResult,
} from "@/lib/api";
import { fmtNum, fmtUSD } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toaster } from "@/components/ui/sonner";
import { AgentPanel } from "@/components/AgentPanel";
import { FxWidget } from "@/components/FxWidget";
import { InvoiceCard } from "@/components/InvoiceCard";
import { NewInvoiceDialog } from "@/components/NewInvoiceDialog";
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

export default function App() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [risk, setRisk] = useState<Record<number, RiskAssessment>>({});
  const [kycVerified, setKycVerified] = useState(false);
  const [pool, setPool] = useState<PoolStatus | null>(null);
  const [agent, setAgent] = useState<AgentStatus | null>(null);
  const [agentLoading, setAgentLoading] = useState(true);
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

  // Agent status — best-effort; never blocks the rest of the UI.
  const loadAgent = useCallback(() => {
    setAgentLoading(true);
    return api
      .agentStatus()
      .then(setAgent)
      .catch(() => setAgent(null))
      .finally(() => setAgentLoading(false));
  }, []);

  // Load invoices and underwrite each one. Drafts are (re)assessed so the
  // risk-priced advance rate is synced onto the invoice the finance flow reads;
  // financed/settled ones are read through. All best-effort — a risk failure
  // never blocks the financing UI.
  const loadInvoices = useCallback(async () => {
    const list = await api.listInvoices();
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
  }, []);

  useEffect(() => {
    loadAgent(); // best-effort, independent of the main load
    Promise.all([loadInvoices(), loadPool()])
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [loadInvoices, loadPool, loadAgent]);

  // On-chain KYC badge for the exporter (first invoice's creditor). Best-effort.
  const exporterAddress = invoices[0]?.creditor_address;
  useEffect(() => {
    if (!exporterAddress) return;
    api
      .credentialStatus(exporterAddress)
      .then((c) => setKycVerified(c.verified))
      .catch(() => setKycVerified(false));
  }, [exporterAddress]);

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

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Banknote className="size-4" />
            </div>
            <span className="font-semibold tracking-tight">zetlar</span>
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
              <span className="text-sm font-medium">Aguacates de Michoacán</span>
              {kycVerified && (
                <Badge variant="success" className="gap-1">
                  <ShieldCheck className="size-3" />
                  KYC verified ✓
                </Badge>
              )}
            </div>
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
            <TabsTrigger value="agent">
              <Bot className="size-4" />
              Agent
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
                    onCreated={(inv) => setInvoices((prev) => [inv, ...prev])}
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
                      No invoices yet — submit one to get paid today.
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

          {/* ---------------- Autonomous agent view ---------------- */}
          <TabsContent value="agent">
            <AgentPanel
              status={agent}
              loading={agentLoading}
              onRefresh={loadAgent}
              onActed={() => {
                loadInvoices().catch(() => {});
                loadPool();
              }}
            />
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
