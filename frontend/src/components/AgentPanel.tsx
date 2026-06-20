import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Gauge,
  Loader2,
  MinusCircle,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import {
  agentStatus as fetchAgentStatus,
  agentTick,
  updateAgentPolicy,
  type AgentAction,
  type AgentDecision,
  type AgentPolicy,
  type AgentStats,
  type AgentStatus,
} from "@/dashboard/data/api";
import { fmtNum, fmtUSD, shortHash, shortId, txUrl } from "@/lib/format";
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
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";

// --- helpers ----------------------------------------------------------------

const pct = (v: string | number | undefined) =>
  v == null || v === "" ? null : `${(Number(v) * 100).toFixed(1)}%`;

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const secs = Math.round((Date.now() - then) / 1000);
  if (secs < 5) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

const ACTION_META: Record<
  AgentAction,
  { icon: LucideIcon; tone: string; ring: string; label: string }
> = {
  ACTED: {
    icon: CheckCircle2,
    tone: "text-success",
    ring: "border-success/30 bg-success/5",
    label: "Funded",
  },
  BLOCKED: {
    icon: ShieldAlert,
    tone: "text-amber-500",
    ring: "border-amber-500/30 bg-amber-500/5",
    label: "Blocked",
  },
  SKIPPED: {
    icon: MinusCircle,
    tone: "text-muted-foreground",
    ring: "bg-muted/40",
    label: "Skipped",
  },
  ERROR: {
    icon: AlertTriangle,
    tone: "text-destructive",
    ring: "border-destructive/30 bg-destructive/5",
    label: "Error",
  },
};

// --- small building blocks --------------------------------------------------

function Tile({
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
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </span>
      <span className={cn("text-lg font-semibold tabular-nums", accent && "text-success")}>
        {value}
      </span>
    </div>
  );
}

function Guardrail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

function EditField({
  label, value, onChange, prefix, suffix, step,
}: {
  label: string; value: string; onChange: (v: string) => void; prefix?: string; suffix?: string; step?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-md bg-muted/40 px-3 py-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1.5">
        {prefix && <span className="text-sm text-muted-foreground">{prefix}</span>}
        <Input type="number" step={step} value={value} onChange={(e) => onChange(e.target.value)} className="h-8 tabular-nums" />
        {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}

function MachineRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span className="font-mono text-[11px]">{children}</span>
    </div>
  );
}

// --- one activity row -------------------------------------------------------

function DecisionRow({ d }: { d: AgentDecision }) {
  const meta = ACTION_META[d.action] ?? ACTION_META.SKIPPED;
  const Icon = meta.icon;
  const acted = d.action === "ACTED";
  const counterparty = d.invoice_reference || "an invoice";

  // HUMAN headline.
  let headline: string;
  if (acted) {
    const who = d.invoice_reference ? ` · ${d.invoice_reference}` : "";
    headline = `Funded ${d.amount ? fmtUSD(d.amount) : "advance"}${who}`;
  } else if (d.action === "BLOCKED") {
    headline = `Held back ${counterparty}`;
  } else if (d.action === "ERROR") {
    headline = `Failed on ${counterparty}`;
  } else {
    headline = `Skipped ${counterparty}`;
  }

  const score = d.inputs?.score as string | number | undefined;
  const dp = d.inputs?.default_probability as string | number | undefined;
  const spread = d.inputs?.net_spread_apr as string | number | undefined;

  const explorerHref =
    d.explorer_url ?? (d.tx_hash ? txUrl(d.tx_hash) : undefined);

  return (
    <li className={cn("rounded-lg border p-3.5", meta.ring)}>
      <div className="flex items-start gap-3">
        <Icon className={cn("mt-0.5 size-4 shrink-0", meta.tone)} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {/* HUMAN line */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold">{headline}</span>
            <Badge variant="outline" className="gap-1 font-normal text-muted-foreground">
              <Bot className="size-3" />
              AGENT
            </Badge>
            <span className="text-xs text-muted-foreground">{relativeTime(d.created_at)}</span>
          </div>

          {/* WHY */}
          {d.rationale && (
            <p className="text-xs leading-snug text-muted-foreground">{d.rationale}</p>
          )}

          {/* MACHINE details */}
          {acted ? (
            <div className="mt-1 flex flex-col gap-1 rounded-md border bg-background/60 p-2.5">
              {d.loan_id && (
                <MachineRow label="Loan · XLS-66">{shortId(d.loan_id)}</MachineRow>
              )}
              {d.mpt_issuance_id && (
                <MachineRow label="Receivable token · XLS-33">
                  {shortId(d.mpt_issuance_id)}
                </MachineRow>
              )}
              {d.tx_hash && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-muted-foreground">Tx</span>
                  {explorerHref ? (
                    <a
                      href={explorerHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
                    >
                      {shortHash(d.tx_hash)}
                      <ArrowUpRight className="size-3" />
                    </a>
                  ) : (
                    <span className="font-mono text-[11px]">{shortHash(d.tx_hash)}</span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              {d.rule && (
                <Badge variant="secondary" className="font-mono font-normal">
                  {d.rule}
                </Badge>
              )}
              {score != null && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  score {Number(score).toFixed(0)}
                </span>
              )}
              {dp != null && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  default {pct(dp)}
                </span>
              )}
              {spread != null && (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  net spread {pct(spread)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

// --- panel ------------------------------------------------------------------

export function AgentPanel({
  status,
  loading,
  onRefresh,
  onActed,
}: {
  status: AgentStatus | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onActed: () => void;
}) {
  const [policy, setPolicy] = useState<AgentPolicy | null>(status?.policy ?? null);
  const [stats, setStats] = useState<AgentStats | null>(status?.stats ?? null);
  const [decisions, setDecisions] = useState<AgentDecision[]>(
    status?.latest_decisions ?? [],
  );
  const [running, setRunning] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  // Local editable copy of the guardrails (rates kept as % for the form).
  const [draft, setDraft] = useState({
    min_score: "", max_advance_per_invoice: "", max_advance_per_cycle: "",
    pool_cost_apr: "", recovery_rate: "", require_kyc: true, require_spread: true,
  });
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function startEdit() {
    if (!policy) return;
    setDraft({
      min_score: String(Number(policy.min_score)),
      max_advance_per_invoice: String(Number(policy.max_advance_per_invoice)),
      max_advance_per_cycle: String(Number(policy.max_advance_per_cycle)),
      pool_cost_apr: (Number(policy.pool_cost_apr) * 100).toFixed(2),
      recovery_rate: (Number(policy.recovery_rate) * 100).toFixed(2),
      require_kyc: policy.require_kyc,
      require_spread: policy.require_spread,
    });
    setEditing(true);
  }

  async function savePolicy() {
    setSavingPolicy(true);
    try {
      const res = await updateAgentPolicy({
        min_score: draft.min_score,
        max_advance_per_invoice: draft.max_advance_per_invoice,
        max_advance_per_cycle: draft.max_advance_per_cycle,
        pool_cost_apr: String(Number(draft.pool_cost_apr) / 100),
        recovery_rate: String(Number(draft.recovery_rate) / 100),
        require_kyc: draft.require_kyc,
        require_spread: draft.require_spread,
      });
      setPolicy(res.policy);
      setEditing(false);
      toast.success("Guardrails updated", { description: `Saved: ${res.changed.join(", ")}` });
      await onRefresh();
    } catch (e) {
      toast.error("Could not save guardrails", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setSavingPolicy(false);
    }
  }

  // Mirror parent-provided status into local state.
  useEffect(() => {
    if (status) {
      setPolicy(status.policy);
      setStats(status.stats);
      setDecisions(status.latest_decisions ?? []);
    }
  }, [status]);

  // Poll the feed every ~4s while the agent is enabled. Best-effort.
  const pollStatus = useCallback(async () => {
    try {
      const s = await fetchAgentStatus();
      setPolicy(s.policy);
      setStats(s.stats);
      setDecisions(s.latest_decisions ?? []);
    } catch {
      /* ignore — never disrupt the UI */
    }
  }, []);

  useEffect(() => {
    if (!policy?.enabled) {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    pollRef.current = setInterval(pollStatus, 4000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
  }, [policy?.enabled, pollStatus]);

  async function onToggle(next: boolean) {
    if (!policy) return;
    setToggling(true);
    const prev = policy;
    setPolicy({ ...policy, enabled: next }); // optimistic
    try {
      const res = await updateAgentPolicy({ enabled: next });
      setPolicy(res.policy);
      toast.success(next ? "Agent armed" : "Agent paused", {
        description: next
          ? "It will fund eligible invoices on the next cycle."
          : "Kill switch engaged — no autonomous funding.",
      });
    } catch (e) {
      setPolicy(prev); // revert
      toast.error("Could not update agent", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setToggling(false);
    }
  }

  async function onRunCycle() {
    setRunning(true);
    try {
      const res = await agentTick();
      setStats(res.stats);
      setDecisions((prev) => {
        const fresh = res.decisions ?? [];
        const ids = new Set(fresh.map((d) => d.id));
        return [...fresh, ...prev.filter((d) => !ids.has(d.id))];
      });
      const funded = res.summary.funded ?? 0;
      const headline =
        funded > 0
          ? `Funded ${funded} invoice${funded === 1 ? "" : "s"}`
          : "Cycle complete";
      toast.success(headline, {
        description:
          res.summary.detail ??
          `Considered ${res.summary.considered ?? 0} · funded ${funded}.`,
      });
      onActed();
      await onRefresh();
    } catch (e) {
      toast.error("Agent cycle failed", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setRunning(false);
    }
  }

  if (loading && !policy) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-64" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!policy || !stats) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Agent not available. Ensure the backend is running and seeded.
        </CardContent>
      </Card>
    );
  }

  const enabled = policy.enabled;

  return (
    <div className="flex flex-col gap-6">
      {/* ---------------- Agent control ---------------- */}
      <Card className={cn("transition-colors", enabled && "border-success/40")}>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Bot className="size-4 text-primary" />
                Agent control
                <Badge variant={enabled ? "success" : "outline"} className="gap-1">
                  <span
                    className={cn(
                      "inline-block size-1.5 rounded-full",
                      enabled ? "bg-success" : "bg-muted-foreground/50",
                    )}
                  />
                  {enabled ? "Armed" : "Paused"}
                </Badge>
              </CardTitle>
              <CardDescription>
                Autonomous underwriter — funds eligible invoices on-chain within your guardrails.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {toggling && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
              <Switch
                checked={enabled}
                disabled={toggling}
                onCheckedChange={onToggle}
                aria-label="Enable agent"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-5">
          {/* Stat tiles */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              icon={CheckCircle2}
              label="Funded"
              value={fmtNum(stats.funded_count)}
              accent={stats.funded_count > 0}
            />
            <Tile
              icon={TrendingUp}
              label="Funded total"
              value={fmtUSD(stats.funded_total_usd)}
              accent={Number(stats.funded_total_usd) > 0}
            />
            <Tile icon={Wallet} label="Drafts waiting" value={fmtNum(stats.drafts_waiting)} />
            <Tile icon={ShieldAlert} label="Blocked" value={fmtNum(stats.blocked_count)} />
          </div>

          {/* Guardrails — editable */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="size-3.5" />
                Guardrails
              </span>
              {editing ? (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={savingPolicy}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={savePolicy} disabled={savingPolicy}>
                    {savingPolicy && <Loader2 data-icon="inline-start" className="animate-spin" />}
                    Save guardrails
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={startEdit}>
                  Edit
                </Button>
              )}
            </div>

            {editing ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <EditField label="Min risk score (auto-fund floor)" value={draft.min_score} suffix="/100" onChange={(v) => setDraft((d) => ({ ...d, min_score: v }))} />
                <EditField label="Cost-of-capital hurdle" value={draft.pool_cost_apr} suffix="%" step="0.01" onChange={(v) => setDraft((d) => ({ ...d, pool_cost_apr: v }))} />
                <EditField label="Per-invoice limit" value={draft.max_advance_per_invoice} prefix="$" onChange={(v) => setDraft((d) => ({ ...d, max_advance_per_invoice: v }))} />
                <EditField label="Per-cycle cap" value={draft.max_advance_per_cycle} prefix="$" onChange={(v) => setDraft((d) => ({ ...d, max_advance_per_cycle: v }))} />
                <EditField label="Assumed recovery on default" value={draft.recovery_rate} suffix="%" step="0.01" onChange={(v) => setDraft((d) => ({ ...d, recovery_rate: v }))} />
                <div className="flex flex-col justify-center gap-2 rounded-md bg-muted/40 px-3 py-2">
                  <label className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">KYC required</span>
                    <Switch checked={draft.require_kyc} onCheckedChange={(v) => setDraft((d) => ({ ...d, require_kyc: v }))} />
                  </label>
                  <label className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Positive spread required</span>
                    <Switch checked={draft.require_spread} onCheckedChange={(v) => setDraft((d) => ({ ...d, require_spread: v }))} />
                  </label>
                </div>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <Guardrail label="Min risk score" value={Number(policy.min_score).toFixed(0)} />
                <Guardrail label="Cost-of-capital hurdle" value={pct(policy.pool_cost_apr) ?? "—"} />
                <Guardrail label="Per-invoice limit" value={fmtUSD(policy.max_advance_per_invoice, 0)} />
                <Guardrail label="Per-cycle cap" value={fmtUSD(policy.max_advance_per_cycle, 0)} />
                <Guardrail label="KYC required" value={<Badge variant={policy.require_kyc ? "success" : "outline"} className="font-normal">{policy.require_kyc ? "Yes" : "No"}</Badge>} />
                <Guardrail label="Positive spread required" value={<Badge variant={policy.require_spread ? "success" : "outline"} className="font-normal">{policy.require_spread ? "Yes" : "No"}</Badge>} />
              </div>
            )}
          </div>

          <Separator />

          {/* Run cycle */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Runs the agent over all draft invoices now — underwrites, checks guardrails, and
              funds the eligible ones from the lender pool.
            </p>
            <Button
              size="lg"
              className="shrink-0"
              disabled={running}
              onClick={onRunCycle}
            >
              {running ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <Play data-icon="inline-start" />
              )}
              {running ? "Running cycle…" : "Run agent cycle"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ---------------- Agent activity ---------------- */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            Agent activity
            {enabled && (
              <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                <span className="inline-block size-1.5 animate-pulse rounded-full bg-success" />
                live
              </span>
            )}
          </CardTitle>
          <CardDescription>
            Every decision, in plain English — with the on-chain proof for each one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {decisions.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
              <Gauge className="size-6" />
              <p className="text-sm">No decisions yet — run a cycle to see the agent work.</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {decisions.map((d) => (
                <DecisionRow key={d.id} d={d} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
