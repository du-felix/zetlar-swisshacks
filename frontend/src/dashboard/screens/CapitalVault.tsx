import { Droplets, ExternalLink } from "lucide-react";
import { Eyebrow, Metric, Panel, Pill, ProgressBar } from "../components/primitives";
import { AreaSpark } from "../components/charts";
import { getCapital } from "../data/mock";
import { getPool } from "../data/api";
import { useAsync } from "../data/useApi";
import { pct, usd } from "../lib/format";

export function CapitalVault() {
  const c = getCapital();
  const { data: pool } = useAsync(getPool);
  const live = pool?.seeded ? pool : null;

  // On-chain when the vault is live; mock projection otherwise. The TVL/deployed/
  // headroom/utilization/lenders below are read straight from the XLS-65 vault.
  const facility = live ? Number(live.tvl) : c.facility;
  const vaultDeployed = live ? Number(live.deployed) : c.vaultDeployed;
  const vaultHeadroom = live ? Number(live.available) : c.vaultHeadroom;
  const utilization = facility ? vaultDeployed / facility : 0;
  const lenders = live
    ? live.lenders!.map((l) => ({
        name: l.name,
        committed: Number(l.deposited),
        deployed: Number(l.deposited) * utilization,
        apy: c.lenders.find((m) => m.name === l.name)?.apy ?? c.netSpread,
      }))
    : c.lenders;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-3">
        {/* vault */}
        <Panel className="relative overflow-hidden lg:col-span-2">
          <div className="z-mesh pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <Eyebrow><Droplets className="mr-1 inline size-3" /> Liquidity vault · XLS-65</Eyebrow>
              {live && live.explorer ? (
                <a href={live.explorer.vault_account} target="_blank" rel="noreferrer" className="inline-flex">
                  <Pill tone="mint" dot>on-chain · Devnet <ExternalLink className="size-3" /></Pill>
                </a>
              ) : (
                <Pill tone="muted" dot>indicative</Pill>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
              <div>
                <div className="text-[12px] text-z-muted">TVL{live ? "" : " (facility)"}</div>
                <Metric value={facility} format="usd-compact" className="text-[36px] font-semibold text-z-ink" />
              </div>
              <div>
                <div className="text-[12px] text-z-muted">Deployed</div>
                <Metric value={vaultDeployed} format="usd-compact" className="text-[28px] font-semibold text-z-blue" />
              </div>
              <div>
                <div className="text-[12px] text-z-muted">Headroom</div>
                <Metric value={vaultHeadroom} format="usd-compact" className="text-[28px] font-semibold text-z-mint" />
              </div>
              {live?.cover_available && (
                <div>
                  <div className="text-[12px] text-z-muted">First-loss cover · XLS-66</div>
                  <Metric value={Number(live.cover_available)} format="usd-compact" className="text-[28px] font-semibold text-z-coral" />
                </div>
              )}
            </div>

            {/* deployed vs headroom bar */}
            <div className="mt-5">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-black/[0.045]">
                <div className="h-full bg-gradient-to-r from-z-blue to-z-blue/70" style={{ width: `${utilization * 100}%` }} />
                <div className="h-full bg-z-mint/30" style={{ width: `${(1 - utilization) * 100}%` }} />
              </div>
              <div className="mt-2 flex justify-between font-mono text-[11px] text-z-muted">
                <span>{(utilization * 100).toFixed(0)}% deployed</span>
                <span>draws down automatically when demand spikes</span>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-1 text-[11px] text-z-muted">Utilization · last 7 weeks</div>
              <AreaSpark values={c.utilization.map((u) => u.value)} color="#2f6bff" height={52} />
            </div>
          </div>
        </Panel>

        {/* net spread waterfall */}
        <Panel className="flex flex-col">
          <Eyebrow>Net spread after cost of capital</Eyebrow>
          <div className="mt-3 space-y-3">
            {[
              { label: "Gross yield", value: c.grossYield, tone: "text-z-mint", bar: c.grossYield / 20 },
              { label: "− Cost of capital", value: c.costOfCapital, tone: "text-z-coral", bar: c.costOfCapital / 20 },
            ].map((r) => (
              <div key={r.label}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[12.5px] text-z-ink">{r.label}</span>
                  <span className={`tnum font-mono text-[13px] ${r.tone}`}>{pct(r.value)}</span>
                </div>
                <ProgressBar value={r.bar} tone={r.label.startsWith("−") ? "coral" : "mint"} />
              </div>
            ))}
            <div className="mt-1 border-t border-z-line/50 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-z-ink">Net spread</span>
                <Metric value={c.netSpread} format="pct" className="text-[22px] font-semibold text-z-mint" />
              </div>
            </div>
          </div>
          <p className="mt-auto pt-4 text-[11.5px] leading-relaxed text-z-muted">
            Small-ticket nearshoring paper, recycled ~6×/yr and mostly insured — fundable, DFI-grade spread.
          </p>
        </Panel>
      </div>

      {/* lenders / LP view */}
      <Panel pad={false} className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-z-line/50 px-5 py-3.5">
          <span className="text-[14px] font-semibold text-z-ink">Capital contributors</span>
          <span className="text-[12px] text-z-muted">{lenders.length} LPs · senior + mezzanine</span>
        </div>
        <div className="grid grid-cols-[1.6fr_1fr_1fr_0.8fr] gap-2 border-b border-z-line/40 px-5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-z-muted">
          <span>Contributor</span>
          <span className="text-right">Committed</span>
          <span className="text-right">Deployed</span>
          <span className="text-right">APY</span>
        </div>
        <div className="divide-y divide-z-line/40">
          {lenders.map((l) => (
            <div key={l.name} className="grid grid-cols-[1.6fr_1fr_1fr_0.8fr] items-center gap-2 px-5 py-3.5">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] text-z-ink">{l.name}</div>
                <div className="mt-1.5 max-w-[180px]">
                  <ProgressBar value={l.deployed / l.committed} tone="blue" />
                </div>
              </div>
              <span className="tnum text-right font-mono text-[13px] text-z-ink">{usd(l.committed, { compact: true })}</span>
              <span className="tnum text-right font-mono text-[13px] text-z-blue">{usd(l.deployed, { compact: true })}</span>
              <span className="tnum text-right font-mono text-[13px] text-z-mint">{pct(l.apy)}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-z-line/50 bg-z-base/30 px-5 py-3">
          <p className="text-[11px] text-z-muted">
            Senior facility provided by <span className="text-z-ink">AMINA Bank</span> (licensed) — fiat / IBAN layer is partner-provided.
          </p>
        </div>
      </Panel>
    </div>
  );
}
