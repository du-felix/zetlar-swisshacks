import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2, Target, TrendingUp, XCircle } from "lucide-react";
import {
  agentDecisions,
  listInvoices,
  type AgentDecision,
  type ApiInvoice,
} from "@/dashboard/data/api";
import { fmtUSD } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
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
  repaid: { label: "Repaid ✓", icon: CheckCircle2, cls: "text-success border-success/30 bg-success/5" },
  outstanding: { label: "Outstanding", icon: Clock, cls: "text-amber-600 border-amber-500/30 bg-amber-500/5" },
  default: { label: "Default", icon: XCircle, cls: "text-destructive border-destructive/30 bg-destructive/5" },
  unknown: { label: "—", icon: Clock, cls: "text-muted-foreground" },
};

interface FundedRow {
  id: number;
  ref: string;
  exporter: string;
  buyer: string;
  advance: number;
  face: number;
  score: number;
  pd: number;
  predSpread: number;
  outcome: Outcome;
  realizedGross: number | null; // face − advance, captured when repaid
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

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setErr(null);
      try {
        const [decisions, page] = await Promise.all([
          agentDecisions(),
          listInvoices({ limit: 500 }),
        ]);
        const byId = new Map<number, ApiInvoice>(page.results.map((i) => [i.id, i]));
        const byRef = new Map<string, ApiInvoice>(page.results.map((i) => [i.reference, i]));
        const funded: FundedRow[] = (decisions as AgentDecision[])
          .filter((d) => d.action === "ACTED")
          .map((d) => {
            const inv = (d.invoice != null ? byId.get(d.invoice) : undefined) ?? byRef.get(d.invoice_reference);
            const face = inv ? Number(inv.amount) : 0;
            const advance = Number(inv?.financed_amount ?? d.amount ?? 0);
            const outcome = inv ? outcomeOf(inv.status) : "unknown";
            return {
              id: d.id,
              ref: d.invoice_reference,
              exporter: inv?.creditor_name ?? "—",
              buyer: inv?.debtor_name ?? "—",
              advance,
              face,
              score: Number((d.inputs?.score as number) ?? 0),
              pd: Number((d.inputs?.default_probability as number) ?? 0),
              predSpread: Number((d.inputs?.net_spread_apr as number) ?? 0),
              outcome,
              realizedGross: outcome === "repaid" ? face - advance : null,
            };
          });
        if (alive) setRows(funded);
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "Failed to load");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const repaid = rows?.filter((r) => r.outcome === "repaid") ?? [];
  const outstanding = rows?.filter((r) => r.outcome === "outstanding") ?? [];
  const defaulted = rows?.filter((r) => r.outcome === "default") ?? [];
  const resolved = repaid.length + defaulted.length;
  const hitRate = resolved > 0 ? (repaid.length / resolved) * 100 : null;
  const totalFunded = rows?.reduce((s, r) => s + r.advance, 0) ?? 0;
  const realizedGross = repaid.reduce((s, r) => s + (r.realizedGross ?? 0), 0);
  const avgPredPd = rows && rows.length ? (rows.reduce((s, r) => s + r.pd, 0) / rows.length) * 100 : 0;
  const realizedDefaultRate = resolved > 0 ? (defaulted.length / resolved) * 100 : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Target className="size-4 text-primary" /> Decision performance</CardTitle>
        <CardDescription>
          Was each financing the right call? Every funded invoice is scored on its real outcome —
          repaid (correct, earned the spread), still outstanding (pre-maturity), or defaulted (loss) —
          and realized results are compared to what the agent predicted.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading outcomes…</div>
        ) : err ? (
          <div className="py-8 text-center text-sm text-destructive">{err}</div>
        ) : !rows || rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">No funded invoices yet — run an agent cycle, then settle one to see outcomes.</div>
        ) : (
          <>
            {/* scorecard */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile icon={TrendingUp} label="Funded book" value={fmtUSD(totalFunded, 0)} sub={`${rows.length} invoices`} />
              <StatTile icon={Target} label="Repayment hit-rate" value={hitRate == null ? "—" : `${hitRate.toFixed(0)}%`} sub={`${repaid.length} repaid · ${defaulted.length} default · ${outstanding.length} open`} tone={hitRate === 100 ? "text-success" : undefined} />
              <StatTile icon={CheckCircle2} label="Realized spread captured" value={fmtUSD(realizedGross, 0)} sub="discount earned on repaid deals" tone="text-success" />
              <StatTile icon={XCircle} label="Predicted vs realized default" value={`${avgPredPd.toFixed(1)}% → ${realizedDefaultRate == null ? "n/a" : realizedDefaultRate.toFixed(0) + "%"}`} sub="model PD vs actual loss rate" />
            </div>

            {/* per-deal table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Invoice</th>
                    <th className="py-2 px-3 text-right font-medium">Advance</th>
                    <th className="py-2 px-3 text-right font-medium">Score</th>
                    <th className="py-2 px-3 text-right font-medium">Pred. default</th>
                    <th className="py-2 px-3 text-right font-medium">Pred. spread</th>
                    <th className="py-2 px-3 font-medium">Outcome</th>
                    <th className="py-2 pl-3 text-right font-medium">Realized</th>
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
                        <td className="py-2.5 px-3 text-right tabular-nums">{r.score.toFixed(0)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{(r.pd * 100).toFixed(1)}%</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{(r.predSpread * 100).toFixed(1)}%</td>
                        <td className="py-2.5 px-3">
                          <Badge variant="outline" className={cn("gap-1 font-normal", m.cls)}><Icon className="size-3" />{m.label}</Badge>
                        </td>
                        <td className="py-2.5 pl-3 text-right tabular-nums">
                          {r.realizedGross != null ? <span className="text-success">+{fmtUSD(r.realizedGross, 0)}</span> : <span className="text-muted-foreground">pending</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              A funded invoice is <span className="text-success">correct</span> once the buyer repays at maturity (settled) — the agent
              captured the priced discount with no loss. A <span className="text-destructive">default</span> (cancelled / clawed back) is a
              loss. Outstanding deals are pre-maturity. Compare the model's average predicted default to the realized loss rate to judge calibration.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
