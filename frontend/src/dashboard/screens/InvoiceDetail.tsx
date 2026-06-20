import type { ReactNode } from "react";
import { ArrowLeft, ExternalLink, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Eyebrow, Money, Panel, Pill, ProgressBar } from "../components/primitives";
import { TrustMeter } from "../components/Verification";
import { getInvoice } from "../data/mock";
import { STAGE_LABEL } from "../data/types";
import { EXPLORER, dateShort, pct, shortHash, usd } from "../lib/format";
import { useRails } from "../lib/rails";

const LAYERS = [
  { key: "buyer", label: "Buyer credit", weight: 0.7, note: "the primary credit — carries the deal" },
  { key: "invoice", label: "Invoice / fraud", weight: 0.18, note: "CFDI behaviour, SAT/RUG gates" },
  { key: "exporter", label: "Exporter", weight: 0.12, note: "thin-file friendly · down-weighted, floored" },
] as const;

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-z-line/50 bg-z-base/40 p-3.5">
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-1.5 text-[17px] font-semibold text-z-ink">{children}</div>
    </div>
  );
}

export function InvoiceDetail({ invoiceId, onBack }: { invoiceId: string; onBack: () => void }) {
  const inv = getInvoice(invoiceId);
  const { rails } = useRails();

  if (!inv) {
    return (
      <Panel className="grid place-items-center py-16 text-center">
        <p className="text-z-muted">Deal not found.</p>
        <button onClick={onBack} className="mt-3 text-sm text-z-mint hover:underline">
          ← Back to pipeline
        </button>
      </Panel>
    );
  }

  const decisionTone = inv.decision === "APPROVE" ? "mint" : inv.decision === "REVIEW" ? "amber" : "coral";

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button onClick={onBack} className="mb-2 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-z-muted transition-colors hover:text-z-ink">
            <ArrowLeft className="size-3" /> Pipeline
          </button>
          <div className="flex items-center gap-3">
            <h2 className="text-[22px] font-semibold tracking-tight text-z-ink">{inv.exporter}</h2>
            <span className="text-z-muted">→</span>
            <span className="text-[16px] text-z-ink">{inv.buyer}</span>
          </div>
          <div className="mt-1 flex items-center gap-2 font-mono text-[11.5px] text-z-muted">
            <span>{inv.ref}</span>
            <span>·</span>
            <span>{inv.exporterCity}</span>
            <span>·</span>
            <span>{inv.sector}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone="muted">{STAGE_LABEL[inv.stage]}</Pill>
          <Pill tone={decisionTone as "mint"}>{inv.decision}</Pill>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* left: verification + risk */}
        <div className="space-y-5 lg:col-span-2">
          {/* verification hero */}
          <Panel glow={inv.decision === "APPROVE"} className="relative overflow-hidden">
            <div className="z-mesh pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative grid gap-6 md:grid-cols-[1.1fr_1fr]">
              <TrustMeter signals={inv.verification} />
              <div className="flex flex-col justify-center rounded-xl border border-z-line/50 bg-z-base/40 p-4">
                <ShieldCheck className="size-5 text-z-mint" />
                <p className="mt-2 text-[13.5px] leading-relaxed text-z-ink">
                  We underwrite the <span className="font-semibold text-z-ink">buyer</span>, not the exporter.
                </p>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-z-muted">
                  {inv.buyer} ({inv.buyerRating}) confirmed this receivable. A strong, confirmed buyer overrides a
                  thin {inv.exporterTenureMonths}-month exporter file — risk sits with the obligor who actually pays.
                </p>
              </div>
            </div>
          </Panel>

          {/* risk breakdown */}
          <Panel>
            <div className="flex items-center justify-between">
              <Eyebrow>Risk score · buyer-anchored</Eyebrow>
              <span className="tnum font-mono text-[15px] font-semibold text-z-ink">{inv.riskScore}<span className="text-z-muted">/100</span></span>
            </div>
            <div className="mt-4 space-y-4">
              {LAYERS.map((l) => {
                const score = inv.breakdown[l.key];
                const tone = l.key === "buyer" ? "mint" : l.key === "invoice" ? "blue" : "muted";
                return (
                  <div key={l.key}>
                    <div className="mb-1.5 flex items-center justify-between">
                      <div className="flex items-baseline gap-2">
                        <span className="text-[13.5px] font-medium text-z-ink">{l.label}</span>
                        <span className="font-mono text-[10.5px] text-z-muted">w {(l.weight * 100).toFixed(0)}%</span>
                      </div>
                      <span className="tnum font-mono text-[12.5px] text-z-ink">{score}</span>
                    </div>
                    <ProgressBar value={score / 100} tone={tone as "mint"} />
                    <p className="mt-1 text-[11px] text-z-muted">{l.note}</p>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Advance rate">{inv.advanceRate > 0 ? pct(inv.advanceRate * 100, 0) : "—"}</Stat>
              <Stat label="Limit"><span className="font-mono">{usd(inv.limit, { compact: true })}</span></Stat>
              <Stat label="Priced spread"><span className="text-z-mint">{pct(inv.pricedSpread)}</span></Stat>
              <Stat label="Expected loss"><span className="font-mono">{usd(inv.expectedLoss)}</span></Stat>
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-z-line/50 bg-z-base/40 px-4 py-2.5">
              {inv.insured ? (
                <>
                  <span className="size-2 rounded-full bg-z-blue" />
                  <span className="text-[12.5px] text-z-ink">
                    Trade-credit insured via <span className="font-medium text-z-ink">{inv.insurer}</span> — LGD wrapped ~90%, lifting the advance.
                  </span>
                </>
              ) : (
                <>
                  <span className="size-2 rounded-full bg-z-amber" />
                  <span className="text-[12.5px] text-z-muted">Uninsured — advance held to {pct(inv.advanceRate * 100, 0)}; insurance would lift it.</span>
                </>
              )}
            </div>
          </Panel>
        </div>

        {/* right: on-chain trail */}
        <Panel pad={false} className="self-start overflow-hidden">
          <div className="flex items-center justify-between border-b border-z-line/50 px-5 py-3.5">
            <span className="text-[14px] font-semibold text-z-ink">On-chain trail</span>
            <Pill tone="blue">{rails ? "machine" : "human"}</Pill>
          </div>
          <div className="relative px-5 py-4">
            <div className="absolute bottom-6 left-[31px] top-6 w-px bg-z-line/60" />
            <div className="space-y-1">
              {inv.onchain.map((step) => (
                <div key={step.key} className="relative flex gap-3.5 py-2.5">
                  <span
                    className={cn(
                      "z-card relative z-10 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-bold",
                      step.done ? "text-z-mint" : "text-z-muted",
                    )}
                  >
                    <span className={cn("size-2 rounded-full", step.done ? "bg-z-mint" : "bg-z-muted/40")} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-z-ink">{step.label}</span>
                      {step.amount != null && (
                        <Money amount={step.amount} asset={step.asset === "MXNB" ? "MXNB" : "RLUSD"} className="text-[12.5px] font-medium text-z-ink" />
                      )}
                    </div>
                    <p key={String(rails)} className="z-dissolve mt-0.5 text-[11.5px] text-z-muted">
                      {rails ? step.machine : step.human}
                    </p>
                    {step.txHash && (
                      <a
                        href={EXPLORER + step.txHash}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-mono text-[10.5px] text-z-blue/80 transition-colors hover:text-z-blue"
                      >
                        {shortHash(step.txHash)} <ExternalLink className="size-2.5" />
                      </a>
                    )}
                    {!step.done && <span className="mt-1 block font-mono text-[10px] text-z-muted">pending</span>}
                    {step.at && <span className="ml-2 font-mono text-[10px] text-z-muted">{dateShort(step.at)}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-z-line/50 bg-z-base/30 px-5 py-3">
            <p className="text-[11px] leading-relaxed text-z-muted">
              Settlement on RLUSD + MXNB over the XRPL Permissioned DEX. IBAN / fiat layer provided by{" "}
              <span className="text-z-ink">AMINA Bank</span> — shown as an integration point.{" "}
              <span className="text-z-muted/70">Tx hashes mocked.</span>
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
