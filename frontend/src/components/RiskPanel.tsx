import { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  ShieldQuestion,
  ShieldCheck,
  FileSpreadsheet,
  Building2,
  Loader2,
  Gauge,
} from "lucide-react";
import {
  api,
  type AssessResult,
  type RiskAssessment,
  type RiskDecision,
  type SatResult,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const DECISION_META: Record<
  RiskDecision,
  { label: string; variant: "success" | "secondary" | "destructive"; bar: string }
> = {
  APPROVE: { label: "Approved", variant: "success", bar: "bg-success" },
  REVIEW: { label: "Manual review", variant: "secondary", bar: "bg-amber-500" },
  DECLINE: { label: "Declined", variant: "destructive", bar: "bg-destructive" },
};

const pct = (v: string | number) => `${(Number(v) * 100).toFixed(1)}%`;

const INPUT_CLS =
  "h-8 w-full rounded-md border bg-background px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";

function ScoreBar({ score, tone }: { score: number; tone: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full transition-all", tone)}
        style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
      />
    </div>
  );
}

export function RiskPanel({
  invoiceId,
  assessment,
  onUpdated,
}: {
  invoiceId: number;
  assessment: RiskAssessment;
  onUpdated: (result: AssessResult) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [showSat, setShowSat] = useState(false);
  const [form, setForm] = useState({ cfdi_uuid: "", issuer_rfc: "", receiver_rfc: "" });
  const meta = DECISION_META[assessment.decision];
  const score = Number(assessment.score);
  const gates = Object.values(assessment.gates);

  const cfdiLive = assessment.data_sources.cfdi === "live";
  const sat = assessment.data_sources.cfdi_sat as SatResult | undefined;
  const estado = sat?.estado ?? null;
  const vigente = (estado ?? "").toLowerCase() === "vigente";
  const canVerify =
    form.cfdi_uuid.trim() !== "" &&
    form.issuer_rfc.trim() !== "" &&
    form.receiver_rfc.trim() !== "";

  async function refreshCredit() {
    setBusy("credit");
    try {
      onUpdated(await api.refreshCredit(invoiceId));
    } finally {
      setBusy(null);
    }
  }

  async function verifyCfdi() {
    setBusy("cfdi");
    try {
      onUpdated(await api.importCfdi(invoiceId, form));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-lg border bg-muted/40 p-4">
      {/* Header: decision + score */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Gauge className="size-4 text-muted-foreground" />
          Instant underwriting
        </span>
        <Badge variant={meta.variant}>{meta.label}</Badge>
      </div>

      <div className="mb-3 flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Risk score</span>
          <span className="text-2xl font-semibold tabular-nums">
            {score.toFixed(0)}
            <span className="text-sm font-normal text-muted-foreground">
              {" "}
              / 100 · Grade {assessment.band}
            </span>
          </span>
        </div>
        <div className="flex flex-col items-end gap-1 text-right">
          <span className="text-xs text-muted-foreground">
            {assessment.decision === "DECLINE" ? "Advance rate" : "Risk-priced advance"}
          </span>
          <span className="text-lg font-semibold tabular-nums">
            {pct(assessment.recommended_advance_rate)}
          </span>
        </div>
      </div>

      {/* Hard gates */}
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {gates.map((g) => (
          <span
            key={g.label}
            className={cn(
              "inline-flex items-center gap-1 text-xs",
              g.passed ? "text-success" : "text-destructive",
            )}
          >
            {g.passed ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <XCircle className="size-3.5" />
            )}
            {g.label}
          </span>
        ))}
      </div>

      {/* Factor breakdown */}
      <dl className="flex flex-col gap-2.5">
        {assessment.breakdown.map((f) => (
          <div key={f.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <dt className="font-medium">
                {f.label}
                <span className="ml-1.5 text-muted-foreground">
                  {(f.weight * 100).toFixed(0)}%
                </span>
              </dt>
              <dd className="tabular-nums text-muted-foreground">
                {f.score.toFixed(0)}/100
              </dd>
            </div>
            <ScoreBar
              score={f.score}
              tone={
                f.score >= 70 ? "bg-success" : f.score >= 50 ? "bg-amber-500" : "bg-destructive"
              }
            />
            <p className="text-[11px] leading-tight text-muted-foreground">{f.note}</p>
          </div>
        ))}
      </dl>

      {/* Reasons */}
      {assessment.reasons.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 border-t pt-3">
          {assessment.reasons.map((r, i) => (
            <li key={i} className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <ShieldQuestion className="mt-0.5 size-3.5 shrink-0" />
              {r}
            </li>
          ))}
        </ul>
      )}

      {/* Data sources + SAT verification */}
      <div className="mt-3 flex flex-col gap-3 border-t pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {cfdiLive ? (
              <Badge variant={vigente ? "success" : "destructive"}>
                {vigente ? (
                  <ShieldCheck data-icon="inline-start" />
                ) : (
                  <XCircle data-icon="inline-start" />
                )}
                SAT: {estado}
              </Badge>
            ) : (
              <Badge variant="outline" className="text-muted-foreground">
                Demo data
              </Badge>
            )}
            <span className="text-[11px] text-muted-foreground">
              {cfdiLive
                ? "CFDI validated on SAT · credit & sanctions: demo"
                : "Feeds: CFDI · credit bureau · sanctions"}
            </span>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => setShowSat((s) => !s)}
            >
              <FileSpreadsheet data-icon="inline-start" />
              Verify on SAT
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={refreshCredit}
            >
              {busy === "credit" ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <Building2 data-icon="inline-start" />
              )}
              Refresh credit
            </Button>
          </div>
        </div>

        {showSat && (
          <div className="flex flex-col gap-2 rounded-md border bg-background/60 p-3">
            <p className="text-[11px] text-muted-foreground">
              Validate the real receivable against SAT's public CFDI service
              (Vigente / Cancelado + EFOS). Total is taken from the invoice amount.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                className={INPUT_CLS}
                placeholder="CFDI UUID (folio fiscal)"
                value={form.cfdi_uuid}
                onChange={(e) => setForm((f) => ({ ...f, cfdi_uuid: e.target.value }))}
              />
              <input
                className={INPUT_CLS}
                placeholder="Issuer RFC (emisor)"
                value={form.issuer_rfc}
                onChange={(e) => setForm((f) => ({ ...f, issuer_rfc: e.target.value }))}
              />
              <input
                className={INPUT_CLS}
                placeholder="Receiver RFC (receptor)"
                value={form.receiver_rfc}
                onChange={(e) => setForm((f) => ({ ...f, receiver_rfc: e.target.value }))}
              />
            </div>
            <div className="flex items-center justify-end">
              <Button size="sm" disabled={busy !== null || !canVerify} onClick={verifyCfdi}>
                {busy === "cfdi" ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <ShieldCheck data-icon="inline-start" />
                )}
                Validate with SAT
              </Button>
            </div>
            {sat && (
              <p className="text-[11px] text-muted-foreground">
                Result:{" "}
                <span className={vigente ? "text-success" : "text-destructive"}>
                  {estado}
                </span>
                {sat.validacion_efos ? ` · EFOS ${sat.validacion_efos}` : ""}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
