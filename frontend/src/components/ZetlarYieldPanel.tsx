import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Coins,
  Gauge,
  Layers,
  Loader2,
  Play,
  Plus,
  Shield,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import {
  depositJunior,
  depositSenior,
  getFund,
  runEngine,
  type EngineRunRecord,
  type FundStack,
  type FundStatus,
  type OnchainLoan,
} from "@/dashboard/data/api";
import { fmtNum, fmtPct, fmtUSD, shortHash, shortId } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

/** Truncated, monospace, clickable explorer link. */
function ExplorerLink({
  id,
  href,
  kind = "id",
}: {
  id: string;
  href: string;
  kind?: "id" | "hash";
}) {
  if (!id) return <span className="font-mono text-xs text-muted-foreground">—</span>;
  const label = kind === "hash" ? shortHash(id) : shortId(id);
  if (!href) return <span className="font-mono text-xs">{label}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
    >
      {label}
      <ArrowUpRight className="size-3" />
    </a>
  );
}

export function ZetlarYieldPanel() {
  const [status, setStatus] = useState<FundStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getFund()
      .then((s) => active && setStatus(s))
      .catch(() => active && setStatus(null))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (loading && !status) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-72" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
    );
  }

  if (!status || status.seeded === false) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <Layers className="size-8 text-muted-foreground" />
          <p className="font-medium">Zetlar Yield isn't seeded yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {status && status.seeded === false
              ? status.detail
              : "The structured product hasn't been stood up on Devnet."}{" "}
            Run <code className="font-mono text-foreground">python manage.py seed_demo --reset</code> to
            originate the vault, broker and tranches.
          </p>
        </CardContent>
      </Card>
    );
  }

  return <FundView stack={status} onRefresh={(s) => setStatus({ seeded: true, ...s })} />;
}

function FundView({
  stack,
  onRefresh,
}: {
  stack: FundStack;
  onRefresh: (s: FundStack) => void;
}) {
  const { tranches, structure, waterfall, stress, onchain, pool } = stack;
  const senior = tranches.senior;
  const junior = tranches.junior;
  const exporter = tranches.exporter;

  const seniorCap = Number(senior.capital);
  const juniorCap = Number(junior.capital);
  const bookSize = Number(structure.book_size);
  // Exporter holdback buffer expressed in dollars against the deployed book.
  const exporterBuffer = Number(structure.deployed_senior) * Number(exporter.first_loss_pct);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">
          Zetlar Yield — a tranched receivables pool
        </h2>
        <p className="text-sm text-muted-foreground">
          The same on-chain advances, sliced into risk. Banks buy the protected top; equity backs the
          first loss and takes the levered upside.
        </p>
      </div>

      {/* ---------------- HERO: the capital stack ---------------- */}
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <CapitalStack
          seniorCap={seniorCap}
          juniorCap={juniorCap}
          exporterBuffer={exporterBuffer}
        />

        {/* Structure strip */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Gauge className="size-4 text-primary" />
              Structure
            </CardTitle>
            <CardDescription>How hard the senior capital is working.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Metric
                label="Leverage"
                value={`${fmtNum(structure.leverage, 2)}×`}
                sub={`of ${fmtNum(structure.target_leverage, 2)}× target`}
              />
              <Metric label="Book size" value={fmtUSD(bookSize, 0)} sub="receivables financed" />
              <Metric
                label="Cover ratio"
                value={`${fmtNum(structure.cover_ratio, 2)}×`}
                sub="junior + holdback vs. loss"
              />
              <Metric
                label="Senior deployed"
                value={fmtUSD(structure.deployed_senior, 0)}
                sub={`${fmtUSD(structure.idle_senior, 0)} idle`}
              />
            </div>
            <div
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium",
                structure.carry_positive
                  ? "bg-success/10 text-success"
                  : "bg-destructive/10 text-destructive",
              )}
            >
              {structure.carry_positive ? (
                <>
                  <TrendingUp className="size-4" />
                  Positive carry — spread covers the senior coupon + fees
                </>
              ) : (
                <>
                  <TrendingDown className="size-4" />
                  NEGATIVE CARRY — the book loses money before defaults
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ---------------- Tranche cards ---------------- */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* SENIOR */}
        <Card className="border-primary/30">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="size-4 text-primary" />
                Senior — protected
              </CardTitle>
              <Badge variant="secondary" className="font-normal">
                {senior.token}
              </Badge>
            </div>
            <CardDescription>For banks · treasuries · stablecoin capital</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Metric label="Capital" value={fmtUSD(senior.capital, 0)} big />
            <div className="grid grid-cols-3 gap-3">
              <Metric label="Capped coupon" value={fmtPct(senior.coupon_apr)} />
              <Metric label="Realised APR" value={fmtPct(senior.realised_apr)} accent />
              <Metric label="Impairment p" value={fmtPct(senior.impairment_prob, 2)} />
            </div>
          </CardContent>
        </Card>

        {/* JUNIOR */}
        <Card className="border-amber-500/40">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Zap className="size-4 text-amber-500" />
                Junior — first loss / equity
              </CardTitle>
              <Badge variant="secondary" className="font-normal">
                {junior.token}
              </Badge>
            </div>
            <CardDescription>Asymmetric · levered · real wipeout risk</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Metric label="Capital" value={fmtUSD(junior.capital, 0)} big />
            <div className="grid grid-cols-2 gap-3">
              <Metric label="Target APR" value={fmtPct(junior.target_apr)} accent />
              <Metric label="Compounded APY" value={fmtPct(junior.compounded_apy)} accent />
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <TrendingDown className="size-3.5" />
                Tail risk · per {waterfall.cycle_days}-day cycle
              </p>
              <div className="grid grid-cols-3 gap-3">
                <Metric label="VaR 95" value={fmtPct(junior.var95)} small danger />
                <Metric label="CVaR 95" value={fmtPct(junior.cvar95)} small danger />
                <Metric label="Wipeout p" value={fmtPct(junior.wipeout_prob, 2)} small danger />
              </div>
            </div>
            <div className="flex items-center justify-between border-t pt-2 text-xs text-muted-foreground">
              <span>JUNIOR MPT issuance</span>
              <ExplorerLink
                id={junior.issuance_id}
                href={onchain.broker_explorer_url}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ---------------- Waterfall + stress ---------------- */}
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Waterfall waterfall={waterfall} juniorCap={juniorCap} />
        <StressCallout stress={stress} />
      </div>

      {/* ---------------- Deposit forms ---------------- */}
      <div className="grid gap-6 lg:grid-cols-2">
        <DepositForm
          variant="senior"
          title="Invest senior"
          description="Protected coupon, paid before the junior. Deposits into the XLS-65 vault."
          icon={<Building2 className="size-4 text-primary" />}
          defaultAmount="250000"
          onSubmit={(name, amount) => depositSenior(name, amount)}
          onDone={onRefresh}
        />
        <DepositForm
          variant="junior"
          title="Back the junior"
          description="First-loss equity — levered upside, real wipeout risk. Mints JUNIOR MPT."
          icon={<Zap className="size-4 text-amber-500" />}
          defaultAmount="50000"
          onSubmit={(name, amount) => depositJunior(name, amount)}
          onDone={onRefresh}
        />
      </div>

      {/* ---------------- Engine runner ---------------- */}
      <EngineRunner runs={stack.runs} onDone={onRefresh} />

      <div className="flex items-center justify-center gap-2 pt-1 text-xs text-muted-foreground">
        <Layers className="size-3.5" />
        {pool.name} · {stack.network} · XLS-65 vault + XLS-66 broker, tranched into senior / junior
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Capital stack — the hero waterfall                                 */
/* ------------------------------------------------------------------ */

function CapitalStack({
  seniorCap,
  juniorCap,
  exporterBuffer,
}: {
  seniorCap: number;
  juniorCap: number;
  exporterBuffer: number;
}) {
  const total = seniorCap + juniorCap + Math.max(exporterBuffer, 0) || 1;
  // Floor the visual height so thin layers stay legible.
  const h = (v: number) => Math.max((v / total) * 100, v > 0 ? 7 : 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Layers className="size-4 text-primary" />
          Capital stack
        </CardTitle>
        <CardDescription>Losses hit the bottom first; the top gets paid first.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-1.5">
          {/* SENIOR — top, protected */}
          <StackLayer
            tone="senior"
            role="Senior · protected"
            sub="paid first · capped coupon"
            capital={seniorCap}
            heightPct={h(seniorCap)}
          />
          {/* JUNIOR — first loss */}
          <StackLayer
            tone="junior"
            role="Junior · first loss"
            sub="absorbs losses · levered upside"
            capital={juniorCap}
            heightPct={h(juniorCap)}
          />
          {/* EXPORTER holdback — thin */}
          <StackLayer
            tone="exporter"
            role="Exporter holdback"
            sub="per-invoice first dollar of loss"
            capital={exporterBuffer}
            heightPct={h(exporterBuffer)}
          />
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
          <span>Total committed</span>
          <span className="font-medium tabular-nums text-foreground">
            {fmtUSD(seniorCap + juniorCap, 0)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function StackLayer({
  tone,
  role,
  sub,
  capital,
  heightPct,
}: {
  tone: "senior" | "junior" | "exporter";
  role: string;
  sub: string;
  capital: number;
  heightPct: number;
}) {
  const styles: Record<typeof tone, string> = {
    senior: "border-primary/40 bg-primary/10 text-foreground",
    junior: "border-amber-500/40 bg-amber-500/10 text-foreground",
    exporter: "border-muted-foreground/30 bg-muted text-muted-foreground",
  };
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border px-4 py-3",
        styles[tone],
      )}
      style={{ minHeight: `${heightPct}px` }}
    >
      <div className="flex flex-col">
        <span className="text-sm font-semibold">{role}</span>
        <span className="text-xs opacity-70">{sub}</span>
      </div>
      <span className="text-base font-semibold tabular-nums">{fmtUSD(capital, 0)}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Waterfall breakdown                                                */
/* ------------------------------------------------------------------ */

function Waterfall({
  waterfall,
  juniorCap,
}: {
  waterfall: FundStack["waterfall"];
  juniorCap: number;
}) {
  const rows: { label: string; value: number; op: "+" | "−" | "=" }[] = [
    { label: "Gross income", value: Number(waterfall.gross_income), op: "+" },
    { label: "Management fee", value: -Number(waterfall.mgmt_fee), op: "−" },
    { label: "Expected loss", value: -Number(waterfall.expected_loss), op: "−" },
    { label: "Senior coupon", value: -Number(waterfall.senior_coupon), op: "−" },
    { label: "Junior residual", value: Number(waterfall.junior_residual), op: "=" },
  ];
  const roe = Number(waterfall.junior_roe_cycle);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Coins className="size-4 text-primary" />
          Waterfall · per {waterfall.cycle_days}-day cycle
        </CardTitle>
        <CardDescription>
          Where each dollar of income lands before the junior keeps the residual.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col">
        {rows.map((r) => {
          const isResult = r.op === "=";
          return (
            <div
              key={r.label}
              className={cn(
                "flex items-center justify-between gap-3 py-2.5",
                isResult ? "border-t font-semibold" : "border-b last:border-0",
              )}
            >
              <span
                className={cn(
                  "flex items-center gap-2 text-sm",
                  !isResult && r.value < 0 && "text-muted-foreground",
                )}
              >
                <span className="inline-flex size-5 items-center justify-center rounded bg-muted font-mono text-xs">
                  {r.op}
                </span>
                {r.label}
              </span>
              <span
                className={cn(
                  "text-sm tabular-nums",
                  isResult
                    ? r.value >= 0
                      ? "text-success"
                      : "text-destructive"
                    : r.value < 0
                      ? "text-muted-foreground"
                      : "",
                )}
              >
                {r.value < 0 ? "−" : ""}
                {fmtUSD(Math.abs(r.value), 0)}
              </span>
            </div>
          );
        })}
        <p className="pt-2 text-xs text-muted-foreground">
          Junior earns {fmtPct(roe)} on equity this cycle ({waterfall.cycle_days} days) on{" "}
          {fmtUSD(juniorCap, 0)} of first-loss capital.
        </p>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Stress callout                                                     */
/* ------------------------------------------------------------------ */

function StressCallout({ stress }: { stress: FundStack["stress"] }) {
  const wiped = stress.junior_wiped;
  const pnl = Number(stress.junior_pnl);
  return (
    <Card className={cn(wiped ? "border-destructive/40" : "border-success/40")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <TrendingDown className={cn("size-4", wiped ? "text-destructive" : "text-success")} />
          Bad day · defaults ×8
        </CardTitle>
        <CardDescription>What happens to each tranche under a stress wave.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div
          className={cn(
            "rounded-lg px-3 py-3 text-sm font-medium",
            wiped ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success",
          )}
        >
          {wiped
            ? "Junior is wiped out — equity holders lose their stake."
            : "Junior absorbs the hit and survives — senior is untouched."}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Metric label="Stress default" value={fmtPct(stress.stress_default_prob, 2)} small />
          <Metric
            label="Junior P&L"
            value={`${pnl < 0 ? "−" : ""}${fmtUSD(Math.abs(pnl), 0)}`}
            small
            danger={pnl < 0}
          />
          <Metric
            label="Senior loss"
            value={fmtUSD(stress.senior_loss, 0)}
            small
            danger={Number(stress.senior_loss) > 0}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Deposit form                                                       */
/* ------------------------------------------------------------------ */

function DepositForm({
  variant,
  title,
  description,
  icon,
  defaultAmount,
  onSubmit,
  onDone,
}: {
  variant: "senior" | "junior";
  title: string;
  description: string;
  icon: React.ReactNode;
  defaultAmount: string;
  onSubmit: (
    name: string,
    amount: string,
  ) => Promise<{
    explorer_url?: string;
    cover_explorer_url?: string;
    mint_explorer_url?: string;
    stack: FundStack & { seeded?: boolean };
  }>;
  onDone: (s: FundStack) => void;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState(defaultAmount);
  const [busy, setBusy] = useState(false);
  const [links, setLinks] = useState<{ label: string; href: string }[]>([]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLinks([]);
    try {
      const res = await onSubmit(
        name.trim() || (variant === "senior" ? "Senior LP" : "Junior LP"),
        String(Number(amount) || 0),
      );
      onDone(res.stack);
      const next: { label: string; href: string }[] = [];
      if (res.explorer_url) next.push({ label: "Vault deposit", href: res.explorer_url });
      if (res.cover_explorer_url) next.push({ label: "First-loss cover", href: res.cover_explorer_url });
      if (res.mint_explorer_url) next.push({ label: "JUNIOR mint", href: res.mint_explorer_url });
      setLinks(next.filter((l) => l.href));
      toast.success(`${fmtUSD(Number(amount) || 0, 0)} committed to the ${variant} tranche`, {
        description: "Settled on-chain — verify on the explorer.",
      });
      setName("");
    } catch (err) {
      toast.error("Deposit failed", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={cn(variant === "junior" && "border-amber-500/30")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {icon}
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <form onSubmit={submit} className="flex items-end gap-2">
          <div className="flex flex-1 flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">Name</label>
            <Input
              placeholder={variant === "senior" ? "Treasury fund" : "Equity backer"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="flex w-32 flex-col gap-1.5">
            <label className="text-xs text-muted-foreground">USD</label>
            <Input
              type="number"
              min="0"
              step="10000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-9 tabular-nums"
            />
          </div>
          <Button type="submit" disabled={busy} className="shrink-0">
            {busy ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Plus data-icon="inline-start" />
            )}
            {busy ? "Funding…" : "Deposit"}
          </Button>
        </form>
        {links.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/40 px-3 py-2 text-xs">
            <span className="text-muted-foreground">On-chain proof:</span>
            {links.map((l) => (
              <a
                key={l.label}
                href={l.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                {l.label}
                <ArrowUpRight className="size-3" />
              </a>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Engine runner                                                      */
/* ------------------------------------------------------------------ */

function EngineRunner({
  runs,
  onDone,
}: {
  runs: EngineRunRecord[];
  onDone: (s: FundStack) => void;
}) {
  const [advances, setAdvances] = useState("2");
  const [busy, setBusy] = useState(false);
  const [lastLoans, setLastLoans] = useState<OnchainLoan[]>([]);

  async function run() {
    setBusy(true);
    setLastLoans([]);
    try {
      const res = await runEngine(Number(advances) || 0);
      onDone(res.stack);
      setLastLoans(res.run.onchain_loans ?? []);
      toast.success(
        `Originated ${res.run.onchain_advances} advance${res.run.onchain_advances === 1 ? "" : "s"} on-chain`,
        { description: `Book now ${fmtUSD(res.run.book_size, 0)} at ${fmtNum(res.run.leverage, 2)}× leverage.` },
      );
    } catch (err) {
      toast.error("Engine run failed", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Play className="size-4 text-primary" />
              Run the book
            </CardTitle>
            <CardDescription>
              The trade that runs many times a day, every day — originate a batch of advances on-chain.
            </CardDescription>
          </div>
          <div className="flex items-end gap-2">
            <div className="flex w-24 flex-col gap-1.5">
              <label className="text-xs text-muted-foreground">Advances</label>
              <Input
                type="number"
                min="0"
                max="10"
                step="1"
                value={advances}
                onChange={(e) => setAdvances(e.target.value)}
                className="h-9 tabular-nums"
              />
            </div>
            <Button onClick={run} disabled={busy} className="shrink-0">
              {busy ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <Play data-icon="inline-start" />
              )}
              {busy ? "Originating…" : "Originate batch"}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {lastLoans.length > 0 && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Loans originated this run
            </p>
            <div className="flex flex-col">
              {lastLoans.map((loan, i) => (
                <div
                  key={loan.loan_id || loan.tx_hash || i}
                  className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0"
                >
                  <span className="flex flex-col">
                    <span className="font-mono text-xs text-muted-foreground">
                      loan {shortId(loan.loan_id)}
                    </span>
                    <span className="tabular-nums">{fmtUSD(loan.principal, 0)} → {shortId(loan.borrower ?? "")}</span>
                  </span>
                  <ExplorerLink id={loan.tx_hash} href={loan.explorer_url ?? ""} kind="hash" />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-muted-foreground">Recent runs</p>
          {runs.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No runs yet — originate your first batch.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Run</th>
                    <th className="py-2 pr-3 font-medium">Book</th>
                    <th className="py-2 pr-3 font-medium">Leverage</th>
                    <th className="py-2 pr-3 font-medium">Junior APR</th>
                    <th className="py-2 pr-3 font-medium">CVaR 95</th>
                    <th className="py-2 font-medium">Carry</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2 pr-3 text-muted-foreground">
                        {r.label || `#${r.id}`}
                        <span className="ml-1 text-xs text-muted-foreground/70">
                          · {r.onchain_advances} on-chain
                        </span>
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{fmtUSD(r.book_size, 0)}</td>
                      <td className="py-2 pr-3 tabular-nums">{fmtNum(r.leverage, 2)}×</td>
                      <td className="py-2 pr-3 tabular-nums text-success">{fmtPct(r.junior_apr)}</td>
                      <td className="py-2 pr-3 tabular-nums text-destructive">
                        {fmtPct(r.junior_cvar95)}
                      </td>
                      <td className="py-2">
                        {r.carry_positive ? (
                          <Badge variant="success" className="font-normal">
                            +carry
                          </Badge>
                        ) : (
                          <Badge variant="destructive" className="font-normal">
                            neg
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Small metric primitive                                             */
/* ------------------------------------------------------------------ */

function Metric({
  label,
  value,
  sub,
  accent,
  danger,
  big,
  small,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
  danger?: boolean;
  big?: boolean;
  small?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <span className={cn("text-muted-foreground", small ? "text-[11px]" : "text-xs")}>{label}</span>
      <span
        className={cn(
          "font-semibold tabular-nums",
          big ? "text-2xl" : small ? "text-sm" : "text-lg",
          accent && "text-success",
          danger && "text-destructive",
        )}
      >
        {value}
      </span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  );
}
