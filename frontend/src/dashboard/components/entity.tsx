// Shared building blocks for the entity 360 pages (TenantDetail + BuyerDetail).
// Everything here renders from real ledger-backed records via the derive layer.
import type { ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { Eyebrow, Panel, Pill, ProgressBar } from "./primitives";
import { Donut } from "./charts";
import { EXPLORER, dateShort, pct, shortHash, usd } from "../lib/format";
import type { ApiInvoice } from "../data/api";
import { advancedAt, paidAt, n, statusLabel, statusTone, type RiskAgg } from "../lib/derive";

/** Back link + entity title + subtitle, mirrors the InvoiceDetail header. */
export function DetailHeader({
  eyebrow,
  title,
  meta,
  onBack,
  backLabel,
  right,
}: {
  eyebrow: string;
  title: string;
  meta: ReactNode;
  onBack: () => void;
  backLabel: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <button
          onClick={onBack}
          className="mb-2 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-z-muted transition-colors hover:text-z-ink"
        >
          <ArrowLeft className="size-3" /> {backLabel}
        </button>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-z-muted">{eyebrow}</div>
        <h2 className="mt-0.5 truncate text-[24px] font-semibold tracking-tight text-z-ink">{title}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] text-z-muted">{meta}</div>
      </div>
      {right && <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

/** Compact KPI readout. */
export function Kpi({
  label,
  value,
  sub,
  tone = "ink",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "ink" | "mint" | "blue" | "amber" | "coral";
}) {
  const color = {
    ink: "text-z-ink",
    mint: "text-z-mint",
    blue: "text-z-blue",
    amber: "text-z-amber",
    coral: "text-z-coral",
  }[tone];
  return (
    <Panel>
      <Eyebrow>{label}</Eyebrow>
      <div className={cn("mt-2 tnum font-mono text-[26px] font-semibold leading-none", color)}>{value}</div>
      {sub && <p className="mt-1.5 text-[12px] leading-snug text-z-muted">{sub}</p>}
    </Panel>
  );
}

function TxLink({ hash, label }: { hash?: string | null; label: string }) {
  if (!hash) return <span className="text-z-muted/50">—</span>;
  return (
    <a
      href={EXPLORER + hash}
      target="_blank"
      rel="noreferrer"
      title={`${label} · ${hash}`}
      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-z-blue/80 transition-colors hover:text-z-blue"
    >
      {shortHash(hash)} <ExternalLink className="size-2.5" />
    </a>
  );
}

const TH = "px-3 py-2.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-z-muted whitespace-nowrap";
const TD = "px-3 py-3 align-middle whitespace-nowrap";

/**
 * The transactions ledger — every invoice this entity touched, with the full
 * submitted → advanced → paid timeline and the on-chain proof for each leg.
 */
export function TxTable({
  invoices,
  counterpartyLabel,
  counterpartyOf,
  onOpenCounterparty,
}: {
  invoices: ApiInvoice[];
  counterpartyLabel: string;
  counterpartyOf: (i: ApiInvoice) => string;
  onOpenCounterparty: (name: string) => void;
}) {
  const rows = [...invoices].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  return (
    <Panel pad={false} className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-z-line/50 px-5 py-3.5">
        <span className="text-[14px] font-semibold text-z-ink">Transactions</span>
        <Pill tone="muted">{rows.length} on the ledger</Pill>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-z-line/50">
              <th className={TH}>Reference</th>
              <th className={TH}>{counterpartyLabel}</th>
              <th className={cn(TH, "text-right")}>Face value</th>
              <th className={cn(TH, "text-right")}>Advance</th>
              <th className={TH}>Submitted</th>
              <th className={TH}>Advanced</th>
              <th className={TH}>Paid</th>
              <th className={TH}>Status</th>
              <th className={TH}>On-chain</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-z-line/40">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-5 py-10 text-center text-[13px] text-z-muted">
                  No invoices yet.
                </td>
              </tr>
            ) : (
              rows.map((inv) => (
                <tr key={inv.id} className="transition-colors hover:bg-black/[0.018]">
                  <td className={cn(TD, "font-mono text-[11.5px] text-z-ink")}>{inv.reference}</td>
                  <td className={TD}>
                    <button
                      onClick={() => onOpenCounterparty(counterpartyOf(inv))}
                      className="group inline-flex max-w-[180px] items-center gap-1 truncate text-left text-[12.5px] font-medium text-z-ink transition-colors hover:text-z-mint"
                    >
                      <span className="truncate">{counterpartyOf(inv)}</span>
                      <ArrowUpRight className="size-3 shrink-0 text-z-muted transition-colors group-hover:text-z-mint" />
                    </button>
                  </td>
                  <td className={cn(TD, "tnum text-right font-mono text-z-ink")}>{usd(n(inv.amount))}</td>
                  <td className={cn(TD, "tnum text-right font-mono text-z-muted")}>
                    {n(inv.advance_rate) > 0 ? pct(n(inv.advance_rate) * 100, 0) : "—"}
                  </td>
                  <td className={cn(TD, "font-mono text-[11.5px] text-z-muted")}>{dateShort(inv.created_at)}</td>
                  <td className={cn(TD, "font-mono text-[11.5px] text-z-muted")}>{dateShort(advancedAt(inv))}</td>
                  <td className={cn(TD, "font-mono text-[11.5px] text-z-muted")}>{dateShort(paidAt(inv))}</td>
                  <td className={TD}>
                    <Pill tone={statusTone[inv.status] ?? "muted"}>{statusLabel[inv.status] ?? inv.status}</Pill>
                  </td>
                  <td className={cn(TD, "space-x-2")}>
                    <TxLink hash={inv.financing_tx_hash} label="Advance" />
                    {inv.settlement_tx_hash ? <TxLink hash={inv.settlement_tx_hash} label="Repayment" /> : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

const bandColor: Record<string, string> = {
  A: "#2f7d5d",
  B: "#2f7d5d",
  C: "#3a53e0",
  D: "#9a6b15",
  E: "#b3402f",
  F: "#b3402f",
};

/** Risk profile roll-up across the entity's invoices (face-weighted). */
export function RiskProfile({
  risk,
  loading,
  error,
  caption,
}: {
  risk: RiskAgg | null;
  loading: boolean;
  error: string | null;
  caption: string;
}) {
  return (
    <Panel>
      <div className="flex items-center justify-between">
        <Eyebrow>Risk profile · buyer-anchored</Eyebrow>
        {risk && risk.assessed > 0 && <Pill tone="muted">{risk.assessed} assessed</Pill>}
      </div>

      {loading ? (
        <div className="mt-6 grid place-items-center py-10 text-[13px] text-z-muted">Scoring portfolio…</div>
      ) : error ? (
        <div className="mt-6 grid place-items-center py-10 text-center text-[12.5px] text-z-muted">{error}</div>
      ) : !risk || risk.assessed === 0 ? (
        <div className="mt-6 grid place-items-center py-10 text-center text-[12.5px] text-z-muted">
          No assessments yet — run underwriting on this entity's invoices.
        </div>
      ) : (
        <div className="mt-5 grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
          <div className="justify-self-center">
            <Donut value={Math.max(0, Math.min(1, risk.avgScore / 100))} color={bandColor[risk.band] ?? "#3a53e0"}>
              <div>
                <div className="tnum font-mono text-[26px] font-semibold text-z-ink">{risk.avgScore.toFixed(0)}</div>
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-z-muted">band {risk.band}</div>
              </div>
            </Donut>
          </div>

          <div className="space-y-3.5">
            <div className="grid grid-cols-3 gap-2">
              <DecisionTile label="Approve" value={risk.decisionMix.APPROVE} tone="mint" />
              <DecisionTile label="Review" value={risk.decisionMix.REVIEW} tone="amber" />
              <DecisionTile label="Decline" value={risk.decisionMix.DECLINE} tone="coral" />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[12px]">
                <span className="text-z-muted">Default probability (PD) · weighted</span>
                <span className="tnum font-mono text-z-ink">{pct(risk.avgPd * 100, 2)}</span>
              </div>
              <ProgressBar value={Math.min(1, risk.avgPd * 8)} tone="coral" />
            </div>

            {risk.buyerLayerAvg != null && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[12px]">
                  <span className="text-z-muted">Buyer-credit layer · avg</span>
                  <span className="tnum font-mono text-z-ink">{risk.buyerLayerAvg.toFixed(0)}/100</span>
                </div>
                <ProgressBar value={risk.buyerLayerAvg / 100} tone="mint" />
              </div>
            )}
          </div>
        </div>
      )}
      <p className="mt-4 border-t border-z-line/50 pt-3 text-[11px] leading-relaxed text-z-muted">{caption}</p>
    </Panel>
  );
}

function DecisionTile({ label, value, tone }: { label: string; value: number; tone: "mint" | "amber" | "coral" }) {
  const color = { mint: "text-z-mint", amber: "text-z-amber", coral: "text-z-coral" }[tone];
  return (
    <div className="rounded-xl border border-z-line/50 bg-z-base/40 px-3 py-2.5 text-center">
      <div className={cn("tnum font-mono text-[18px] font-semibold", color)}>{value}</div>
      <div className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-z-muted">{label}</div>
    </div>
  );
}
