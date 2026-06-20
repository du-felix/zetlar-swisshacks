import { useState } from "react";
import {
  ArrowUpRight,
  Coins,
  Droplets,
  Layers,
  Loader2,
  Plus,
  ShieldCheck,
  TrendingUp,
  Users,
  Vault,
} from "lucide-react";
import { toast } from "sonner";

import { api, type PoolStatus } from "@/lib/api";
import { acctUrl, fmtNum, fmtUSD, shortId } from "@/lib/format";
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
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

function PoolStat({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 py-4">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {icon}
          {label}
        </span>
        <span className="text-xl font-semibold tabular-nums">{value}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </CardContent>
    </Card>
  );
}

function ObjectRow({
  label,
  spec,
  id,
  href,
}: {
  label: string;
  spec: string;
  id: string;
  href: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-2.5 last:border-0">
      <div className="flex flex-col">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{spec}</span>
      </div>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
      >
        {shortId(id)}
        <ArrowUpRight className="size-3" />
      </a>
    </div>
  );
}

export function PoolPanel({
  pool,
  loading,
  onChanged,
}: {
  pool: PoolStatus | null;
  loading: boolean;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("100000");
  const [busy, setBusy] = useState(false);

  async function addLiquidity(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.addLiquidity({
        name: name.trim() || "New Lender",
        amount: String(Number(amount) || 0),
      });
      toast.success(`${fmtUSD(res.deposited)} added to the pool`, {
        description: "Deposited into the XLS-65 vault on-chain.",
      });
      setName("");
      onChanged();
    } catch (err) {
      toast.error("Deposit failed", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !pool) {
    return (
      <div className="grid gap-4 sm:grid-cols-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    );
  }

  if (!pool || !pool.seeded) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Pool not seeded. Run <code className="font-mono">python manage.py seed_demo</code>.
        </CardContent>
      </Card>
    );
  }

  const util = Number(pool.utilization_pct);
  const totalDeposited = pool.lenders.reduce((s, l) => s + Number(l.deposited), 0) || 1;
  const yieldEarned = Number(pool.tvl) - totalDeposited;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <PoolStat
          icon={<Vault className="size-3.5" />}
          label="Pool TVL"
          value={fmtUSD(pool.tvl)}
          sub={
            yieldEarned > 0.005 ? (
              <span className="text-success">+{fmtUSD(yieldEarned)} yield earned</span>
            ) : (
              "lender capital (RLUSD)"
            )
          }
        />
        <PoolStat
          icon={<Droplets className="size-3.5" />}
          label="Available now"
          value={fmtUSD(pool.available)}
          sub={`${fmtUSD(pool.deployed)} deployed`}
        />
        <PoolStat
          icon={<ShieldCheck className="size-3.5" />}
          label="First-loss cover"
          value={pool.cover_available ? fmtUSD(pool.cover_available) : "—"}
          sub="absorbs defaults first"
        />
        <PoolStat
          icon={<TrendingUp className="size-3.5" />}
          label="Financed / settled"
          value={`${pool.invoices_financed} / ${pool.invoices_settled}`}
          sub={`${fmtUSD(pool.total_financed)} originated`}
        />
      </div>

      <Card>
        <CardContent className="flex flex-col gap-2 py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Pool utilization</span>
            <span className="tabular-nums text-muted-foreground">{util.toFixed(1)}%</span>
          </div>
          <Progress value={util} />
          <p className="text-xs text-muted-foreground">
            {fmtUSD(pool.deployed)} financing invoices · {fmtUSD(pool.available)} ready to deploy
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* On-chain protocol objects */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="size-4 text-primary" />
              On-chain protocol
            </CardTitle>
            <CardDescription>
              Real XRPL DeFi primitives — click any id to verify on the explorer.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col">
            <ObjectRow
              label="Liquidity vault"
              spec="XLS-65 Single-Asset Vault · USD"
              id={pool.ids.vault_id}
              href={acctUrl(pool.ids.vault_account)}
            />
            <ObjectRow
              label="Loan broker"
              spec="XLS-66 Lending Protocol · originates advances"
              id={pool.ids.loan_broker_id}
              href={acctUrl(pool.ids.vault_account)}
            />
            <ObjectRow
              label="FX pool"
              spec={`AMM ${pool.fx.pair} · ${pool.fx.trading_fee_pct}% fee`}
              id={pool.ids.mm_account}
              href={pool.explorer.mm_account}
            />
            <div className="mt-3 flex items-center justify-between rounded-lg bg-muted/40 p-3 text-sm">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Coins className="size-3.5" />
                FX depth
              </span>
              <span className="tabular-nums">
                {fmtNum(pool.fx.base_reserve)} USD · {fmtNum(pool.fx.quote_reserve)} MXN
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Lenders + add liquidity */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-primary" />
              Lenders ({pool.lenders.length})
            </CardTitle>
            <CardDescription>Capital providers earning short-duration yield.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col">
              {pool.lenders.map((l) => {
                const share = (Number(l.deposited) / totalDeposited) * 100;
                return (
                  <div
                    key={l.address}
                    className="flex items-center justify-between gap-3 border-b py-2.5 last:border-0"
                  >
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">{l.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {l.address.slice(0, 8)}…
                      </span>
                    </div>
                    <div className="flex flex-col items-end">
                      <span className="text-sm font-medium tabular-nums">
                        {fmtUSD(l.deposited)}
                      </span>
                      <Badge variant="secondary" className="font-normal">
                        {share.toFixed(0)}%
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={addLiquidity} className="flex items-end gap-2 pt-1">
              <div className="flex flex-1 flex-col gap-1.5">
                <label className="text-xs text-muted-foreground">Lender name</label>
                <Input
                  placeholder="New fund"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="flex w-28 flex-col gap-1.5">
                <label className="text-xs text-muted-foreground">USD</label>
                <Input
                  type="number"
                  min="0"
                  step="10000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="h-9"
                />
              </div>
              <Button type="submit" disabled={busy} className="shrink-0">
                {busy ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <Plus data-icon="inline-start" />
                )}
                {busy ? "Funding…" : "Add"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
