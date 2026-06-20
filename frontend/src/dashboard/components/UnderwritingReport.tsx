import { useState } from "react";
import { Check, ChevronDown, Minus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UnderwriteResult } from "../data/api";
import { usd } from "../lib/format";

function Section({ title, hint, children, defaultOpen = true }: { title: string; hint?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-z-line bg-z-panel">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3 text-left">
        <div>
          <div className="text-[13px] font-semibold text-z-ink">{title}</div>
          {hint && <div className="text-[11.5px] text-z-muted">{hint}</div>}
        </div>
        <ChevronDown className={cn("size-4 text-z-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="border-t border-z-line px-4 py-3">{children}</div>}
    </div>
  );
}

function Row({ k, v, mono = true, tone }: { k: string; v: React.ReactNode; mono?: boolean; tone?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="text-[12.5px] text-z-muted">{k}</span>
      <span className={cn("text-[12.5px] font-medium", mono && "tnum font-mono", tone ?? "text-z-ink")}>{v}</span>
    </div>
  );
}

function gateIcon(ok: boolean | undefined) {
  if (ok === undefined) return <Minus className="size-3.5 text-z-muted" />;
  return ok ? <Check className="size-3.5 text-z-mint" strokeWidth={3} /> : <X className="size-3.5 text-z-coral" strokeWidth={3} />;
}

const pct = (n: number | undefined, d = 1) => (n == null ? "—" : `${(n * 100).toFixed(d)}%`);

export function UnderwritingReport({ r }: { r: UnderwriteResult }) {
  const [raw, setRaw] = useState(false);
  const s = r.verification.signals;
  const b = r.breakdown ?? {};
  const layers = b.layers ?? {};
  const econ = b.economics ?? {};
  const el = b.expected_loss ?? {};
  const decisionTone = r.decision === "APPROVE" ? "text-z-mint" : r.decision === "REVIEW" ? "text-z-amber" : "text-z-coral";

  // gate booleans
  const satVigente = (s.sat?.estado ?? "").toLowerCase() === "vigente";
  const efosClean = s.sat ? !s.sat.efos_flagged : undefined;
  const rugUnpledged = s.rug ? !s.rug.pledged : undefined;
  const notFinanced = s.registry ? !s.registry.active : undefined;
  const open = s.payment ? s.payment.state === "open" : undefined;

  const layerRows: [string, typeof layers.buyer][] = [
    ["Buyer credit", layers.buyer],
    ["Invoice / fraud", layers.invoice_behavior],
    ["Exporter", layers.exporter],
  ];
  const weightedTotal = layerRows.reduce((sum, [, l]) => sum + (l ? (l.score * l.weight) : 0), 0);

  return (
    <div className="space-y-3">
      {/* headline */}
      <div className="rounded-xl border border-z-line bg-z-panel2 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-z-muted">Decision</span>
          <span className={cn("text-[15px] font-bold", decisionTone)}>{r.decision}</span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <div><div className="text-[10.5px] text-z-muted">Score</div><div className="tnum font-mono text-[18px] font-semibold text-z-ink">{r.score}<span className="text-z-muted text-[12px]">/100</span></div></div>
          <div><div className="text-[10.5px] text-z-muted">Advance</div><div className="tnum font-mono text-[18px] font-semibold text-z-mint">{r.advance_rate > 0 ? pct(r.advance_rate, 1) : "—"}</div></div>
          <div><div className="text-[10.5px] text-z-muted">Limit</div><div className="tnum font-mono text-[18px] font-semibold text-z-ink">{r.limit ? usd(r.limit, { compact: true }) : "—"}</div></div>
        </div>
      </div>

      {/* verification gates */}
      <Section title="Verification gates" hint="Hard gates — any failure forces DECLINE">
        <div className="space-y-2">
          {[
            ["SAT · Vigente", satVigente, s.sat?.estado ?? "—"],
            ["EFOS clean (69-B)", efosClean, s.sat?.efos_flagged ? "Listed" : "Not listed"],
            ["RUG unpledged", rugUnpledged, s.rug?.pledged ? `Pledged · ${s.rug?.holder ?? ""}` : "No prior lien"],
            ["Not double-financed", notFinanced, s.registry?.active ? "Active financing" : "None"],
            ["Open PPD receivable", open, `${s.payment?.method ?? "—"} · ${s.payment?.state ?? "—"}`],
          ].map(([label, ok, detail]) => (
            <div key={label as string} className="flex items-center gap-2.5">
              <span className="grid size-5 shrink-0 place-items-center rounded-md bg-z-panel2 ring-1 ring-inset ring-z-line">{gateIcon(ok as boolean)}</span>
              <span className="flex-1 text-[12.5px] text-z-ink">{label}</span>
              <span className="tnum font-mono text-[11.5px] text-z-muted">{detail as string}</span>
            </div>
          ))}
          <div className="pt-1 text-[11px] text-z-muted">SAT source: {s.sat?.source ?? "—"}{s.sat?.error ? ` · ${s.sat.error}` : ""} · es_cancelable: {s.sat?.es_cancelable ?? "—"}</div>
        </div>
      </Section>

      {/* risk build-up */}
      <Section title="Risk score build-up" hint="weight × layer score = contribution (buyer-anchored)">
        <div className="space-y-2.5">
          {layerRows.map(([name, l]) => (
            <div key={name}>
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] text-z-ink">{name} <span className="font-mono text-[10.5px] text-z-muted">w {l ? pct(l.weight, 0) : "—"}</span></span>
                <span className="tnum font-mono text-[12px] text-z-muted">{l ? `${l.score.toFixed(0)} × ${l.weight} = ` : ""}<span className="text-z-ink">{l ? (l.score * l.weight).toFixed(1) : "—"}</span></span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-z-panel2">
                <div className={cn("h-full rounded-full", name === "Buyer credit" ? "bg-z-mint" : name === "Invoice / fraud" ? "bg-z-blue" : "bg-z-muted")} style={{ width: `${l ? l.score : 0}%` }} />
              </div>
              {l?.note && <div className="mt-0.5 text-[11px] text-z-muted">{l.note}</div>}
              {l?.flags && l.flags.length > 0 && <div className="mt-0.5 text-[11px] text-z-coral">flags: {l.flags.join(", ")}</div>}
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-z-line pt-2">
            <span className="text-[12.5px] font-semibold text-z-ink">Combined score</span>
            <span className="tnum font-mono text-[13px] font-semibold text-z-ink">{weightedTotal.toFixed(1)} / 100</span>
          </div>
        </div>
      </Section>

      {/* on-chain track record */}
      {b.track_record && (b.track_record.prior_deals > 0 || b.track_record.prior_defaults > 0) && (
        <Section
          title="On-chain track record"
          hint="The exporter's own history with us, read off the XRP Ledger"
        >
          <Row k="Prior advances (financed)" v={String(b.track_record.prior_deals)} mono={false} />
          <Row k="Repaid in full" v={String(b.track_record.prior_repaid)} mono={false} tone="text-z-mint" />
          <Row
            k="Defaults"
            v={String(b.track_record.prior_defaults)}
            mono={false}
            tone={b.track_record.prior_defaults > 0 ? "text-z-coral" : "text-z-ink"}
          />
          {b.track_record.prior_defaults > 0 && (
            <Row k="Defaulted amount" v={usd(b.track_record.defaulted_amount)} tone="text-z-coral" />
          )}
          <div className="my-1.5 border-t border-dashed border-z-line" />
          <Row
            k="PD penalty (on-chain)"
            v={b.track_record.pd_add > 0 ? `+${pct(b.track_record.pd_add, 1)}` : "—"}
            tone={b.track_record.pd_add > 0 ? "text-z-coral" : "text-z-ink"}
          />
          <Row
            k="Advance adjustment"
            v={
              b.track_record.advance_adjustment === 0
                ? "—"
                : `${b.track_record.advance_adjustment > 0 ? "+" : ""}${pct(b.track_record.advance_adjustment, 1)}`
            }
            tone={b.track_record.advance_adjustment < 0 ? "text-z-coral" : "text-z-mint"}
          />
          <div className="pt-1.5 text-[11px] text-z-muted">
            Permanent, tamper-evident on a shared ledger — a prior default reprices every future advance.
          </div>
        </Section>
      )}

      {/* expected loss + pricing */}
      <Section title="Expected loss & pricing" hint="EL = PD × LGD × EAD; insurance collapses LGD">
        <Row k="Probability of default (PD)" v={pct(el.pd ?? b.pd, 2)} />
        <Row k="Loss given default (LGD)" v={pct(el.lgd, 1)} />
        <Row k="Exposure at default (EAD)" v={el.ead != null ? usd(el.ead) : "—"} />
        <Row k="Expected loss" v={usd(r.expected_loss)} tone="text-z-coral" />
        <Row k="EL rate (of face)" v={pct(el.el_rate, 2)} />
        <div className="my-1.5 border-t border-dashed border-z-line" />
        <Row k="Advance — uninsured base" v={pct(b.advance_rate_base_uninsured, 1)} />
        <Row k="Advance — applied" v={pct(r.advance_rate, 1)} tone="text-z-mint" />
        <Row k="Insurance applied" v={b.insurance_used ? "Yes" : "No"} mono={false} />
        <Row k="Requires insurance" v={r.requires_insurance ? "Yes" : "No"} mono={false} tone={r.requires_insurance ? "text-z-amber" : "text-z-ink"} />
        <Row k="Portfolio reserve rate" v={pct(b.portfolio_reserve_rate, 2)} />
      </Section>

      {/* unit economics */}
      <Section title="Unit economics (per deal)" hint={`${econ.term_days ?? 60}-day term`}>
        <Row k="Face value" v={econ.face_value != null ? usd(econ.face_value) : "—"} />
        <Row k="Advance (capital deployed)" v={econ.advance != null ? usd(econ.advance) : "—"} />
        <Row k="Discount fee (revenue)" v={econ.discount_fee != null ? `+${usd(econ.discount_fee)}` : "—"} tone="text-z-mint" />
        <Row k="Funding cost" v={econ.funding_cost != null ? `−${usd(econ.funding_cost)}` : "—"} />
        <Row k="Insurance cost" v={econ.insurance_cost != null ? `−${usd(econ.insurance_cost)}` : "—"} />
        <Row k="Expected loss" v={econ.expected_loss != null ? `−${usd(econ.expected_loss)}` : "—"} />
        <div className="my-1.5 border-t border-dashed border-z-line" />
        <Row k="Net profit" v={econ.net_profit != null ? usd(econ.net_profit) : "—"} tone="text-z-ink" />
        <Row k="Net spread (annualised)" v={pct(econ.net_spread_annualized, 2)} tone="text-z-mint" />
      </Section>

      {/* reasons */}
      <Section title="Reasons" defaultOpen={true}>
        <ul className="space-y-1.5">
          {(r.reasons ?? []).map((reason, i) => (
            <li key={i} className="flex gap-2 text-[12.5px] text-z-ink"><span className="text-z-mint">•</span>{reason}</li>
          ))}
          {(r.verification.reasons ?? []).map((reason, i) => (
            <li key={`v${i}`} className="flex gap-2 text-[12px] text-z-muted"><span className="text-z-muted">•</span>{reason}</li>
          ))}
        </ul>
      </Section>

      {/* raw */}
      <button onClick={() => setRaw((v) => !v)} className="flex w-full items-center gap-1.5 text-[12px] font-medium text-z-blue hover:underline">
        <ChevronDown className={cn("size-3.5 transition-transform", raw && "rotate-180")} /> {raw ? "Hide" : "Show"} raw signals & math
      </button>
      {raw && (
        <pre className="overflow-x-auto rounded-xl border border-z-line bg-z-panel2 p-3 font-mono text-[10.5px] leading-relaxed text-z-muted">
          {JSON.stringify({ signals: s, breakdown: b }, null, 2)}
        </pre>
      )}
    </div>
  );
}
