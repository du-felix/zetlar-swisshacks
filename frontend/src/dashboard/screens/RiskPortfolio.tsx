import { cn } from "@/lib/utils";
import { Eyebrow, Metric, Panel } from "../components/primitives";
import { Donut, LossCurve } from "../components/charts";
import { getPortfolio } from "../data/mock";
import type { Concentration } from "../data/types";

function ConcentrationList({ title, items }: { title: string; items: Concentration[] }) {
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
                <span className={cn("tnum font-mono text-[12px]", txt)}>{(c.pct * 100).toFixed(1)}%</span>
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

export function RiskPortfolio() {
  const p = getPortfolio();
  return (
    <div className="space-y-5">
      {/* top stats + insured split */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel className="flex items-center gap-5 lg:col-span-1">
          <Donut value={p.insuredPct} color="#3a53e0">
            <div className="text-center">
              <div className="tnum font-mono text-[22px] font-semibold text-z-ink">{(p.insuredPct * 100).toFixed(0)}%</div>
              <div className="text-[10px] text-z-muted">insured</div>
            </div>
          </Donut>
          <div>
            <Eyebrow>Insurance coverage</Eyebrow>
            <p className="mt-2 text-[13px] leading-relaxed text-z-muted">
              <span className="text-z-blue">{(p.insuredPct * 100).toFixed(0)}%</span> of the book is wrapped with trade-credit
              cover (Allianz Trade · Coface · Atradius), collapsing buyer-default LGD to ~5.5%.
            </p>
          </div>
        </Panel>

        <Panel className="flex flex-col justify-between">
          <Eyebrow>Reserve coverage</Eyebrow>
          <div className="mt-2">
            <Metric value={p.reserveCoverage} format="x" className="text-[40px] font-semibold text-z-mint" />
            <p className="mt-1 text-[12.5px] text-z-muted">portfolio reserve vs modelled expected loss</p>
          </div>
        </Panel>

        <Panel className="flex flex-col justify-between">
          <Eyebrow>Expected loss · book</Eyebrow>
          <div className="mt-2">
            <Metric value={9230} format="usd" className="text-[34px] font-semibold text-z-ink" />
            <p className="mt-1 text-[12.5px] text-z-muted">
              <span className="text-z-mint">0.18%</span> of outstanding — buyer-anchored, mostly insured
            </p>
          </div>
        </Panel>
      </div>

      {/* concentration */}
      <Panel>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[14px] font-semibold text-z-ink">Concentration</span>
          <span className="text-[12px] text-z-muted">structural de-risking — caps per obligor & sector</span>
        </div>
        <div className="mt-4 grid gap-8 lg:grid-cols-3">
          <ConcentrationList title="By buyer" items={p.byBuyer} />
          <ConcentrationList title="By exporter" items={p.byExporter} />
          <ConcentrationList title="By sector" items={p.bySector} />
        </div>
      </Panel>

      {/* expected loss curve */}
      <Panel>
        <div className="flex items-center justify-between">
          <div>
            <Eyebrow>Cumulative expected-loss curve</Eyebrow>
            <p className="mt-1 text-[12.5px] text-z-muted">over a 60-day hold, net of insurance recoveries</p>
          </div>
          <span className="font-mono text-[12px] text-z-coral">peak 1.0% uninsured · 0.1% insured</span>
        </div>
        <div className="mt-4">
          <LossCurve points={p.expectedLossCurve} />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-z-muted">
            <span>day 0</span><span>day 30</span><span>day 60</span>
          </div>
        </div>
      </Panel>
      <p className="px-1 font-mono text-[10.5px] text-z-muted">
        Credit-bureau, SAT/RUG and insurer feeds are mocked for this view · clearly marked. Figures illustrative.
      </p>
    </div>
  );
}
