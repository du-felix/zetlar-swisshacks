import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Coins, Loader2, Lock, ShieldCheck, Target, TrendingUp, XCircle, Zap } from "lucide-react";
import { toast } from "sonner";
import {
  agentDecisions,
  listInvoices,
  settleInvoice,
  type AgentDecision,
  type ApiInvoice,
} from "@/dashboard/data/api";
import { fmtUSD } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Outcome = "repaid" | "outstanding" | "default" | "unknown";

function outcomeOf(status: ApiInvoice["status"]): Outcome {
  if (status === "settled") return "repaid";
  if (status === "financed") return "outstanding";
  if (status === "cancelled") return "default";
  return "unknown";
}

const OUTCOME_META: Record<Outcome, { label: string; icon: typeof CheckCircle2; cls: string }> = {
  repaid: { label: "Repaid", icon: CheckCircle2, cls: "text-success border-success/30 bg-success/5" },
  outstanding: { label: "Outstanding", icon: Clock, cls: "text-amber-600 border-amber-500/30 bg-amber-500/5" },
  default: { label: "Default", icon: XCircle, cls: "text-destructive border-destructive/30 bg-destructive/5" },
  unknown: { label: "—", icon: Clock, cls: "text-muted-foreground" },
};

const DAY = 86400000;

interface FundedRow {
  id: number;
  invoiceId: number | null;
  ref: string;
  exporter: string;
  buyer: string;
  advance: number;        // principal we deployed
  grossFee: number;       // discount fee we charge  ($, = implied_apr × principal × term/yr)
  fundingCost: number;    // our cost of capital      ($, = pool_cost_apr × …)
  expLoss: number;        // priced expected-loss PROVISION ($) — released on repay, only real on default
  grossMargin: number;    // gross − funding = REALIZED net when the deal repays (no default)
  expectedNet: number;    // gross − funding − provision = risk-adjusted net while outstanding
  annNetSpread: number;   // net_spread_apr (annualized %)
  score: number;
  pd: number;
  outcome: Outcome;
  daysToMaturity: number | null;
}

function StatTile({ icon: Icon, label, value, sub, tone }: { icon: typeof Target; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</span>
      <span className={cn("text-xl font-semibold tabular-nums", tone)}>{value}</span>
      {sub && <span className="text-[11px] text-muted-foreground">{sub}</span>}
    </div>
  );
}

export function AgentPerformance() {
  const [rows, setRows] = useState<FundedRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [settling, setSettling] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const [decisions, page] = await Promise.all([agentDecisions(), listInvoices({ limit: 500 })]);
      const byId = new Map<number, ApiInvoice>(page.results.map((i) => [i.id, i]));
      const byRef = new Map<string, ApiInvoice>(page.results.map((i) => [i.reference, i]));
      const now = Date.now();
      const funded: FundedRow[] = (decisions as AgentDecision[])
        .filter((d) => d.action === "ACTED")
        .map((d) => {
          const inv = (d.invoice != null ? byId.get(d.invoice) : undefined) ?? byRef.get(d.invoice_reference);
          const i = d.inputs ?? {};
          // Use the agent's OWN recorded economics (APRs) — authoritative + consistent
          // with the decision it made. $ = APR × principal × term/365. NOT face−advance
          // (which would wrongly count the reserve returned to the exporter).
          const advance = Number((i.principal_usd as number) ?? inv?.financed_amount ?? d.amount ?? 0);
          const term = Number((i.term_days as number) ?? 60) || 60;
          const yr = term / 365;
          const impliedApr = Number((i.implied_apr as number) ?? 0);
          const poolCost = Number((i.pool_cost_apr as number) ?? 0.06);
          const elApr = Number((i.expected_loss_apr as number) ?? 0);
          const netApr = Number((i.net_spread_apr as number) ?? (impliedApr - poolCost - elApr));
          const grossFee = impliedApr * advance * yr;
          const fundingCost = poolCost * advance * yr;
          const expLoss = elApr * advance * yr;
          const grossMargin = grossFee - fundingCost;        // realized on repay
          const expectedNet = grossMargin - expLoss;          // risk-adjusted while open
          void netApr;
          const outcome = inv ? outcomeOf(inv.status) : "unknown";
          const dtm = inv?.due_date ? Math.round((new Date(inv.due_date).getTime() - now) / DAY) : null;
          return {
            id: d.id, invoiceId: inv?.id ?? d.invoice ?? null, ref: d.invoice_reference,
            exporter: inv?.creditor_name ?? "—", buyer: inv?.debtor_name ?? "—",
            advance, grossFee, fundingCost, expLoss, grossMargin, expectedNet, annNetSpread: netApr * 100,
            score: Number((i.score as number) ?? 0),
            pd: Number((i.default_probability as number) ?? 0),
            outcome, daysToMaturity: dtm,
          };
        });
      setRows(funded);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const settle = async (row: FundedRow) => {
    if (row.invoiceId == null) return;
    setSettling(row.id);
    try {
      await settleInvoice(row.invoiceId);
      toast.success("Settled at maturity", { description: `${row.ref} repaid — net ${fmtUSD(row.grossMargin, 0)} captured (no default; provision released).` });
      await load();
    } catch (e) {
      toast.error("Settlement failed", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setSettling(null);
    }
  };

  const repaid = rows?.filter((r) => r.outcome === "repaid") ?? [];
  const outstanding = rows?.filter((r) => r.outcome === "outstanding") ?? [];
  const defaulted = rows?.filter((r) => r.outcome === "default") ?? [];
  const resolved = repaid.length + defaulted.length;
  const hitRate = resolved > 0 ? (repaid.length / resolved) * 100 : null;
  const totalFunded = rows?.reduce((s, r) => s + r.advance, 0) ?? 0;
  // Realized = full margin on repaid (provision released, no default) − actual losses on defaults.
  const realizedNet = repaid.reduce((s, r) => s + r.grossMargin, 0) - defaulted.reduce((s, r) => s + r.advance, 0);
  const pipelineNet = outstanding.reduce((s, r) => s + r.expectedNet, 0); // risk-adjusted, pre-maturity
  const avgAnnSpread = rows && rows.length ? rows.reduce((s, r) => s + r.annNetSpread, 0) / rows.length : 0;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Target className="size-4 text-primary" /> Profit & decision quality</CardTitle>
          <CardDescription>
            Every funded invoice scored on its real outcome and its <span className="font-medium">net</span> economics —
            gross discount minus the cost of capital. A deal resolves when the buyer pays at maturity.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading outcomes…</div>
          ) : err ? (
            <div className="py-8 text-center text-sm text-destructive">{err}</div>
          ) : !rows || rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">No funded invoices yet — run an agent cycle to see outcomes.</div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile icon={TrendingUp} label="Funded book" value={fmtUSD(totalFunded, 0)} sub={`${rows.length} invoices`} />
                <StatTile icon={Coins} label="Realized net profit" value={fmtUSD(realizedNet, 0)} sub={`${repaid.length} repaid (fee − funding) · ${defaulted.length} default`} tone={realizedNet >= 0 ? "text-success" : "text-destructive"} />
                <StatTile icon={Clock} label="In-flight (risk-adj.)" value={fmtUSD(pipelineNet, 0)} sub={`${outstanding.length} open · net of provision`} />
                <StatTile icon={Zap} label="Avg net spread" value={`${avgAnnSpread.toFixed(1)}%`} sub="annualized, after funding cost" tone="text-success" />
              </div>

              {hitRate != null && (
                <div className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  Repayment hit-rate <span className="font-semibold text-success tabular-nums">{hitRate.toFixed(0)}%</span> of resolved deals ·
                  these are the decisions we can already grade. Outstanding ones are pre-maturity.
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Invoice</th>
                      <th className="py-2 px-3 text-right font-medium">Advance</th>
                      <th className="py-2 px-3 text-right font-medium">Gross fee</th>
                      <th className="py-2 px-3 text-right font-medium">− Funding</th>
                      <th className="py-2 px-3 text-right font-medium">− Exp. loss</th>
                      <th className="py-2 px-3 text-right font-medium">Net</th>
                      <th className="py-2 px-3 font-medium">Outcome</th>
                      <th className="py-2 pl-3 text-right font-medium">Maturity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const m = OUTCOME_META[r.outcome];
                      const Icon = m.icon;
                      return (
                        <tr key={r.id} className="border-b last:border-0">
                          <td className="py-2.5 pr-3">
                            <div className="font-medium">{r.exporter}</div>
                            <div className="text-xs text-muted-foreground">→ {r.buyer} · <span className="font-mono">{r.ref}</span></div>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{fmtUSD(r.advance, 0)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-success">+{fmtUSD(r.grossFee, 0)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-muted-foreground">−{fmtUSD(r.fundingCost, 0)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-muted-foreground">
                            {/* expected-loss PROVISION: released once the deal repays */}
                            {r.outcome === "repaid"
                              ? <span className="text-success/70" title="Provision released — no default occurred">released</span>
                              : `−${fmtUSD(r.expLoss, 0)}`}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                            {r.outcome === "default"
                              ? <span className="text-destructive">−{fmtUSD(r.advance, 0)}</span>
                              : r.outcome === "repaid"
                                ? <span className="text-success" title="Realized: fee − funding (provision released)">{fmtUSD(r.grossMargin, 0)}</span>
                                : <span title="Risk-adjusted estimate while outstanding">{fmtUSD(r.expectedNet, 0)}</span>}
                          </td>
                          <td className="py-2.5 px-3"><Badge variant="outline" className={cn("gap-1 font-normal", m.cls)}><Icon className="size-3" />{m.label}</Badge></td>
                          <td className="py-2.5 pl-3 text-right">
                            {r.outcome === "outstanding" ? (
                              <div className="flex items-center justify-end gap-2">
                                <span className="text-xs text-muted-foreground tabular-nums">{r.daysToMaturity != null ? (r.daysToMaturity > 0 ? `in ${r.daysToMaturity}d` : "due") : "—"}</span>
                                <Button size="sm" variant="outline" disabled={settling === r.id} onClick={() => settle(r)}>
                                  {settling === r.id ? <Loader2 className="size-3.5 animate-spin" /> : <Coins className="size-3.5" />} Settle
                                </Button>
                              </div>
                            ) : r.outcome === "repaid" ? (
                              <span className="text-xs text-success">paid ✓</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">
                Expected loss is a <span className="font-medium">provision</span>, not a cost: on a deal that <span className="text-success">repays</span> no
                default occurs, so it's <span className="text-success">released</span> and the realized net is simply <span className="font-medium">fee − funding</span>.
                It only becomes a real loss on a <span className="text-destructive">default</span>. While a deal is <span className="font-medium">outstanding</span> we show
                the risk-adjusted estimate (fee − funding − provision) as a conservative pre-maturity view.
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {/* Where the spread comes from + why us */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-4 text-primary" /> Where the spread comes from</CardTitle>
          <CardDescription>~3% discount over a 60-day term ≈ ~18% gross annualized; after ~6% cost of capital, ~12% net. Why we capture it and the market doesn't:</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {[
            { icon: Target, t: "We underwrite the buyer, not the exporter", b: "Buyer-anchored reverse factoring: a strong US obligor's confirmed payable is the credit — so a thin-file Mexican exporter that every traditional factor declines becomes safely fundable." },
            { icon: ShieldCheck, t: "Verification the market can't cheaply replicate", b: "Live SAT/CFDI status + EFOS + RUG lien search give real-time fraud control and no double-financing — the structural risks that keep incumbents out of this segment." },
            { icon: Zap, t: "On-chain settlement removes the toll", b: "RLUSD/MXNB on XRPL settles in minutes and skips correspondent-banking spread and delay — cost the rest of the corridor still pays." },
            { icon: Lock, t: "Access + information arbitrage, not mispricing", b: "Incumbents demand 3-yr history and pre-cleared buyers, so this exporter segment is simply unserved. We reach it safely and price the risk — that's a durable moat, not a temporary gap." },
          ].map((c) => (
            <div key={c.t} className="flex gap-3 rounded-lg border bg-card p-3">
              <c.icon className="mt-0.5 size-4 shrink-0 text-primary" />
              <div><div className="text-sm font-medium">{c.t}</div><p className="mt-0.5 text-xs leading-snug text-muted-foreground">{c.b}</p></div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
