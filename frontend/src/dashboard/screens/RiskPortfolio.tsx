import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Eyebrow, Metric, Panel, Pill, ProgressBar } from "../components/primitives";
import { Donut } from "../components/charts";
import {
  fetchAllInvoices,
  listAssessments,
  type ApiInvoice,
  type RiskAssessmentRow,
} from "../data/api";
import { buyersFrom, tenantsFrom, n, bandFromScore, type EntityRow } from "../lib/derive";
import { usd, pct } from "../lib/format";

// --------------------------------------------------------------------------- //
// Local derivations (kept in-file; pure functions over the live feeds)        //
// --------------------------------------------------------------------------- //

// Policy caps per obligor (share-of-book). Concentration limits the platform
// runs against — these are governance constants, not data from a feed.
const BUYER_CAP = 0.2;
const EXPORTER_CAP = 0.4;
const TOP_N = 5;

interface ConcRow {
  name: string;
  pct: number; // 0..1 share of live book
  amount: number; // USD exposure
  cap: number; // 0..1 policy cap
}

/** Outstanding exposure for an obligor = Σ live financed principal (face fallback). */
function exposureOf(row: EntityRow): number {
  const out = row.stats.outstanding;
  // Fall back to live face if nothing has been financed yet for this obligor so
  // the bar still reflects committed risk during a fresh demo.
  return out > 0 ? out : row.stats.liveFace;
}

/** Top obligors by exposure, as a share of the total live book. */
function concentration(rows: EntityRow[], cap: number): ConcRow[] {
  const withExp = rows.map((r) => ({ row: r, amount: exposureOf(r) })).filter((x) => x.amount > 0);
  const total = withExp.reduce((s, x) => s + x.amount, 0);
  if (total === 0) return [];
  return withExp
    .sort((a, b) => b.amount - a.amount)
    .slice(0, TOP_N)
    .map((x) => ({ name: x.row.name, amount: x.amount, pct: x.amount / total, cap }));
}

interface PortfolioModel {
  bookExposure: number; // Σ live exposure (outstanding, face fallback)
  byBuyer: ConcRow[];
  byExporter: ConcRow[];
  expectedLoss: number; // Σ pd × exposure over financed invoices
  elRate: number; // EL / financed exposure, 0..1
  financedExposure: number; // exposure base the EL is measured against
  decisionMix: { APPROVE: number; REVIEW: number; DECLINE: number };
  assessed: number;
  avgScore: number; // face-weighted
  band: string;
  bands: { band: string; count: number }[]; // score distribution
}

const FINANCED = new Set(["financed", "settled"]);

function buildModel(invoices: ApiInvoice[], assessments: RiskAssessmentRow[]): PortfolioModel {
  // Concentration views — straight off the real records via the shared roll-up.
  const byBuyer = concentration(buyersFrom(invoices), BUYER_CAP);
  const byExporter = concentration(tenantsFrom(invoices), EXPORTER_CAP);
  const bookExposure =
    byExporter.reduce((s, r) => s + r.amount, 0) || byBuyer.reduce((s, r) => s + r.amount, 0);

  // Index invoices for the EL join.
  const invById = new Map<number, ApiInvoice>(invoices.map((i) => [i.id, i]));

  // Expected loss — Σ default_probability × exposure over invoices that carry
  // (or carried) an advance. Exposure = financed principal, face as fallback.
  let expectedLoss = 0;
  let financedExposure = 0;
  for (const a of assessments) {
    const inv = invById.get(a.invoice);
    if (!inv || !FINANCED.has(inv.status)) continue;
    const exposure = n(inv.financed_amount) || n(inv.amount);
    if (exposure <= 0) continue;
    financedExposure += exposure;
    expectedLoss += n(a.default_probability) * exposure;
  }
  const elRate = financedExposure > 0 ? expectedLoss / financedExposure : 0;

  // Decision mix + score distribution + face-weighted average score.
  const decisionMix = { APPROVE: 0, REVIEW: 0, DECLINE: 0 };
  const bandCounts = new Map<string, number>();
  let wScore = 0;
  let wFace = 0;
  for (const a of assessments) {
    if (a.decision in decisionMix) decisionMix[a.decision] += 1;
    const band = a.band || bandFromScore(n(a.score));
    bandCounts.set(band, (bandCounts.get(band) ?? 0) + 1);
    const inv = invById.get(a.invoice);
    const face = inv ? n(inv.amount) : 1;
    wScore += n(a.score) * face;
    wFace += face;
  }
  const avgScore = wFace > 0 ? wScore / wFace : 0;
  const bands = ["A", "B", "C", "D", "E", "F"]
    .map((band) => ({ band, count: bandCounts.get(band) ?? 0 }))
    .filter((b) => b.count > 0);

  return {
    bookExposure,
    byBuyer,
    byExporter,
    expectedLoss,
    elRate,
    financedExposure,
    decisionMix,
    assessed: assessments.length,
    avgScore,
    band: bandFromScore(avgScore),
    bands,
  };
}

// --------------------------------------------------------------------------- //
// View pieces                                                                 //
// --------------------------------------------------------------------------- //

function ConcentrationList({ title, items }: { title: string; items: ConcRow[] }) {
  if (items.length === 0) {
    return (
      <div>
        <Eyebrow>{title}</Eyebrow>
        <p className="mt-3.5 text-[12.5px] text-z-muted">No live exposure yet.</p>
      </div>
    );
  }
  // Scale each group to its own range so short bars are still readable.
  const scale = Math.max(...items.map((i) => Math.max(i.cap, i.pct))) * 1.12;
  return (
    <div>
      <Eyebrow>{title}</Eyebrow>
      <div className="mt-3.5 space-y-3.5">
        {items.map((c) => {
          const ratio = c.pct / c.cap; // how close to the cap
          const tone = ratio >= 1 ? "coral" : ratio >= 0.85 ? "amber" : "mint";
          const fill = { coral: "bg-z-coral", amber: "bg-z-amber", mint: "bg-z-mint" }[tone];
          const txt = { coral: "text-z-coral", amber: "text-z-amber", mint: "text-z-ink" }[tone];
          return (
            <div key={c.name}>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="truncate text-[13px] text-z-ink">{c.name}</span>
                <span className={cn("tnum font-mono text-[12px]", txt)} title={usd(c.amount)}>
                  {(c.pct * 100).toFixed(1)}%
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-black/[0.045]">
                <div className={cn("h-full rounded-full transition-[width] duration-700", fill)} style={{ width: `${(c.pct / scale) * 100}%` }} />
                {/* policy cap marker */}
                <div className="absolute top-1/2 h-3 w-[2px] -translate-y-1/2 bg-z-muted/50" style={{ left: `${(c.cap / scale) * 100}%` }} title={`Cap ${(c.cap * 100).toFixed(0)}%`} />
              </div>
            </div>
          );
        })}
        <div className="flex items-center gap-2 pt-0.5 font-mono text-[10px] text-z-muted">
          <span className="h-2.5 w-[2px] bg-z-muted/50" /> policy cap
        </div>
      </div>
    </div>
  );
}

const DECISION_TONE = { APPROVE: "mint", REVIEW: "amber", DECLINE: "coral" } as const;
const DECISION_LABEL = { APPROVE: "Approve", REVIEW: "Review", DECLINE: "Decline" } as const;

function DecisionMix({ mix }: { mix: PortfolioModel["decisionMix"] }) {
  const total = mix.APPROVE + mix.REVIEW + mix.DECLINE;
  const order: (keyof typeof mix)[] = ["APPROVE", "REVIEW", "DECLINE"];
  return (
    <div className="space-y-3">
      {/* Stacked share bar */}
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-black/[0.045]">
        {total > 0 &&
          order.map((k) => {
            const w = (mix[k] / total) * 100;
            if (w === 0) return null;
            const fill = { mint: "bg-z-mint", amber: "bg-z-amber", coral: "bg-z-coral" }[DECISION_TONE[k]];
            return <div key={k} className={cn("h-full", fill)} style={{ width: `${w}%` }} />;
          })}
      </div>
      <div className="flex flex-wrap gap-2">
        {order.map((k) => (
          <Pill key={k} tone={DECISION_TONE[k]} dot>
            {DECISION_LABEL[k]} <span className="tnum ml-1 font-mono">{mix[k]}</span>
          </Pill>
        ))}
      </div>
    </div>
  );
}

function BandDistribution({ bands, assessed }: { bands: PortfolioModel["bands"]; assessed: number }) {
  if (bands.length === 0) return <p className="mt-2 text-[12.5px] text-z-muted">No assessments scored yet.</p>;
  return (
    <div className="mt-2 space-y-2.5">
      {bands.map((b) => {
        const share = assessed > 0 ? b.count / assessed : 0;
        const tone = b.band <= "B" ? "mint" : b.band <= "D" ? "amber" : "coral";
        return (
          <div key={b.band} className="flex items-center gap-3">
            <span className="tnum w-4 font-mono text-[12px] font-semibold text-z-ink">{b.band}</span>
            <div className="flex-1">
              <ProgressBar value={share} tone={tone} />
            </div>
            <span className="tnum w-6 text-right font-mono text-[11.5px] text-z-muted">{b.count}</span>
          </div>
        );
      })}
    </div>
  );
}

// --------------------------------------------------------------------------- //
// Screen                                                                       //
// --------------------------------------------------------------------------- //

export function RiskPortfolio() {
  const [invoices, setInvoices] = useState<ApiInvoice[] | null>(null);
  const [assessments, setAssessments] = useState<RiskAssessmentRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([fetchAllInvoices(), listAssessments()])
      .then(([inv, asm]) => {
        setInvoices(inv);
        setAssessments(asm);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const model = useMemo(
    () => (invoices && assessments ? buildModel(invoices, assessments) : null),
    [invoices, assessments],
  );

  if (loading && !model) {
    return (
      <Panel className="flex items-center justify-center gap-2 py-20 text-z-muted">
        <Loader2 className="size-4 animate-spin" /> Building portfolio view…
      </Panel>
    );
  }

  if (error) {
    return (
      <Panel className="flex flex-col items-center gap-3 py-16 text-center">
        <AlertCircle className="size-6 text-z-coral" />
        <p className="text-[14px] text-z-muted">Couldn't reach the API. {error}</p>
        <button onClick={load} className="rounded-lg border border-z-line px-3 py-1.5 text-[13px] text-z-ink hover:border-z-mint/40">Retry</button>
      </Panel>
    );
  }

  if (!model || (model.assessed === 0 && model.bookExposure === 0)) {
    return (
      <Panel className="py-20 text-center text-[13px] text-z-muted">
        No financed exposure or risk assessments yet. Run the underwriter and finance an invoice to populate this view.
      </Panel>
    );
  }

  const elTone = model.elRate <= 0.01 ? "text-z-mint" : model.elRate <= 0.03 ? "text-z-amber" : "text-z-coral";

  return (
    <div className="space-y-5">
      {/* top stats — all live-derived */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel className="flex items-center gap-5 lg:col-span-1">
          <Donut value={model.assessed > 0 ? model.avgScore / 100 : 0} color="#3a53e0">
            <div className="text-center">
              <div className="tnum font-mono text-[22px] font-semibold text-z-ink">{model.band}</div>
              <div className="text-[10px] text-z-muted">avg band</div>
            </div>
          </Donut>
          <div>
            <Eyebrow>Book credit quality</Eyebrow>
            <p className="mt-2 text-[13px] leading-relaxed text-z-muted">
              Face-weighted score <span className="text-z-blue">{model.avgScore.toFixed(0)}</span> across{" "}
              <span className="text-z-ink">{model.assessed}</span> underwritten invoice{model.assessed === 1 ? "" : "s"},
              read live off the risk engine.
            </p>
          </div>
        </Panel>

        <Panel className="flex flex-col justify-between">
          <Eyebrow>Live book exposure</Eyebrow>
          <div className="mt-2">
            <Metric value={model.bookExposure} format="usd" className="text-[34px] font-semibold text-z-ink" />
            <p className="mt-1 text-[12.5px] text-z-muted">outstanding advances across all obligors</p>
          </div>
        </Panel>

        <Panel className="flex flex-col justify-between">
          <Eyebrow>Expected loss · book</Eyebrow>
          <div className="mt-2">
            <Metric value={model.expectedLoss} format="usd" className="text-[34px] font-semibold text-z-ink" />
            <p className="mt-1 text-[12.5px] text-z-muted">
              <span className={elTone}>{pct(model.elRate * 100, 2)}</span> of financed exposure —{" "}
              Σ default-probability × exposure
            </p>
          </div>
        </Panel>
      </div>

      {/* concentration — the key risk view */}
      <Panel>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[14px] font-semibold text-z-ink">Concentration</span>
          <span className="text-[12px] text-z-muted">top obligors by exposure vs. policy caps</span>
        </div>
        <div className="mt-4 grid gap-8 lg:grid-cols-2">
          <ConcentrationList title="By buyer (US obligor)" items={model.byBuyer} />
          <ConcentrationList title="By exporter" items={model.byExporter} />
        </div>
      </Panel>

      {/* decision mix + score distribution */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel>
          <div className="mb-3 flex items-center justify-between">
            <Eyebrow>Underwriting decisions</Eyebrow>
            <span className="tnum font-mono text-[12px] text-z-muted">{model.assessed} assessed</span>
          </div>
          <DecisionMix mix={model.decisionMix} />
        </Panel>

        <Panel>
          <div className="mb-1 flex items-center justify-between">
            <Eyebrow>Score distribution</Eyebrow>
            <span className="font-mono text-[12px] text-z-muted">band A (best) → F</span>
          </div>
          <BandDistribution bands={model.bands} assessed={model.assessed} />
        </Panel>
      </div>

      <p className="px-1 font-mono text-[10.5px] text-z-muted">
        Concentration, expected loss, decisions and scores are computed live from the
        invoice ledger and the risk engine. Trade-credit insurance and bureau LGD overlays
        are not wired to a live feed and are omitted here rather than estimated.
      </p>
    </div>
  );
}
