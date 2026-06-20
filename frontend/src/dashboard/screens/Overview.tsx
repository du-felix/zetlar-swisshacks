import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Repeat, Timer, TrendingUp } from "lucide-react";
import { Eyebrow, Metric, Panel, Pill, ProgressBar, Dual, ChainOnly, HashLink, AddrLink } from "../components/primitives";
import { AreaSpark } from "../components/charts";
import { getOverview, getSettlementFeed } from "../data/mock";
import { getPool } from "../data/api";
import { useAsync } from "../data/useApi";
import { num, timeAgo, usd } from "../lib/format";
import { useTick } from "../lib/hooks";
import { chainMeta, TX_TYPE, shortAddr } from "../lib/chain";

function Kpi({
  label,
  children,
  delta,
  deltaTone = "mint",
}: {
  label: string;
  children: ReactNode;
  delta?: string;
  deltaTone?: "mint" | "coral";
}) {
  return (
    <Panel className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Eyebrow>{label}</Eyebrow>
        {delta && (
          <span className={deltaTone === "mint" ? "text-z-mint" : "text-z-coral"}>
            <span className="font-mono text-[11px]">{delta}</span>
          </span>
        )}
      </div>
      <div className="text-[26px] font-semibold leading-none text-z-ink">{children}</div>
    </Panel>
  );
}

export function Overview() {
  const o = getOverview();
  const feed = getSettlementFeed();
  const tick = useTick(1000);
  const { data: pool } = useAsync(getPool);
  const live = pool?.seeded ? pool : null;
  const cm = chainMeta(pool);

  // Hero KPIs read from the live XLS-65 vault when seeded; mock projection otherwise.
  const capitalDeployed = live ? Number(live.deployed) : o.capitalDeployed;
  const facility = live ? Number(live.tvl) : o.facility;
  const vaultHeadroom = live ? Number(live.available) : o.vaultHeadroom;
  const liveAdvances = live ? live.invoices_financed! : o.liveAdvances;
  const outstanding = live ? Number(live.total_financed) : o.outstanding;
  const util = facility ? capitalDeployed / facility : 0;

  return (
    <div className="space-y-5">
      {/* hero row */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="glass-dark relative overflow-hidden rounded-xl p-6 lg:col-span-2">
          {/* soft royal-blue aura on the deep-blue slab */}
          <div className="pointer-events-none absolute -top-12 left-[28%] h-44 w-72 rounded-full bg-[#3a53e0]/30 blur-3xl" />
          <div className="relative">
            <div className="flex items-start justify-between">
              <div>
                <Eyebrow className="text-white/40">Capital deployed</Eyebrow>
                <div className="mt-2 flex items-end gap-3">
                  <Metric value={capitalDeployed} format="usd" chain="RLUSD" className="font-serif text-[46px] font-medium leading-none text-white" />
                  <Dual
                    className="mb-1"
                    human={live
                      ? <Pill tone="mint" dot>on-chain · Devnet</Pill>
                      : <Pill tone="mint"><TrendingUp className="size-3" /> +18.4% MoM</Pill>}
                    chain={<Pill tone="blue" dot>XLS-65 vault</Pill>}
                  />
                </div>
                <Dual
                  className="mt-2 block max-w-md text-[13px] text-white/55"
                  human={
                    <>
                      Across {liveAdvances} live advances. Facility {usd(facility, { compact: true })} ·{" "}
                      <span className="text-white">{usd(vaultHeadroom, { compact: true })}</span> headroom available.
                    </>
                  }
                  chain={
                    <>
                      Held in single-asset vault{" "}
                      <AddrLink addr={cm.vault} /> · share price{" "}
                      <span className="font-mono text-white">{cm.sharePrice.toFixed(4)}</span>{" "}
                      <span className="font-mono text-z-mint">+{cm.sharePriceDelta.toFixed(4)} today</span>
                    </>
                  }
                />
                <ChainOnly className="mt-1 block font-mono text-[11px] text-white/45">
                  XLS-66 broker {shortAddr(cm.broker)} · issuer {shortAddr(cm.issuer)}
                </ChainOnly>
              </div>
            </div>

            <div className="mt-5">
              <AreaSpark values={o.deployedSeries.map((d) => d.value)} color="#8e9df5" height={64} />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-white/35">
                {o.deployedSeries.map((d) => (
                  <span key={d.label}>{d.label}</span>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center gap-3">
              <span className="font-mono text-[11px] text-white/45">Facility utilization</span>
              <div className="flex-1">
                <ProgressBar value={util} tone="blue" className="bg-white/10" />
              </div>
              <span className="tnum font-mono text-[12px] text-white">{(util * 100).toFixed(0)}%</span>
            </div>
          </div>
        </div>

        {/* recycling */}
        <Panel className="flex flex-col items-center justify-center text-center">
          <Eyebrow className="self-start">
            <Repeat className="mr-1 inline size-3" /> Capital recycling
          </Eyebrow>
          <div className="my-5 text-center">
            <div className="tnum font-serif text-[56px] font-medium leading-none text-z-ink">
              {o.recyclingPerYear.toFixed(1)}<span className="text-z-bronze">×</span>
            </div>
            <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.2em] text-z-muted">
              recycled / yr
            </div>
          </div>
          <p className="text-[12.5px] text-z-muted">
            Each dollar finances <span className="text-z-ink">{o.recyclingPerYear.toFixed(1)} invoices a year</span> —
            deployed, repaid in ~60 days, redeployed.
          </p>
          <div className="mt-3 w-full rounded-xl border border-z-line/50 bg-z-base/40 px-4 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-z-muted">Repaid this month</span>
              <span className="tnum font-mono text-[15px] font-semibold text-z-mint">{usd(o.repaidThisMonth, { compact: true })}</span>
            </div>
          </div>
        </Panel>
      </div>

      {/* kpi grid */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Weighted avg yield" delta="net of cost of capital">
          <Metric value={o.weightedYield} format="pct" className="text-z-mint" />
        </Kpi>
        <Kpi label="Expected loss (book)" delta="71% insured" deltaTone="mint">
          <Metric value={o.expectedLoss} format="usd" chain="RLUSD" />
        </Kpi>
        <Kpi label="Outstanding" delta={`${liveAdvances} advances`}>
          <Metric value={outstanding} format="usd-compact" chain="RLUSD" />
        </Kpi>
        <Kpi label="Avg time-to-cash">
          <Dual
            human={
              <span className="flex items-baseline gap-1.5">
                <Metric value={o.avgTimeToCashMins} format="num" />
                <span className="text-[15px] text-z-muted">min</span>
              </span>
            }
            chain={
              <span className="flex items-baseline gap-1.5 text-z-blue">
                <span className="tnum font-mono">~{cm.ledgerCloseSecs}</span>
                <span className="text-[15px] text-z-muted">s / ledger close</span>
              </span>
            }
          />
          <ChainOnly className="mt-1 block font-mono text-[11px] text-z-muted">
            submit → advance ≈ 110 ledgers
          </ChainOnly>
        </Kpi>
      </div>

      {/* corridor pulse */}
      <Panel pad={false} className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-z-line/50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-z-mint z-live-dot" />
            <span className="text-[14px] font-semibold text-z-ink">Corridor pulse</span>
            <Dual
              className="text-[12px] text-z-muted"
              human={<>· live RLUSD / MXNB settlement</>}
              chain={<span className="font-mono">· XLS-65 vault · XLS-66 broker · XLS-30 AMM</span>}
            />
          </div>
          <Dual
            human={<Pill tone="blue"><Timer className="size-3" /> {o.avgTimeToCashMins} min avg</Pill>}
            chain={<Pill tone="blue" dot>ledger #{num(cm.latestLedger)}</Pill>}
          />
        </div>
        <div className="divide-y divide-z-line/40">
          {feed.map((e) => {
            const out = e.kind === "advance" || e.kind === "fx";
            const fromAddr = e.from === "vault" ? cm.vault : e.from === "AMM" ? cm.amm : null;
            const toAddr = e.to === "vault" ? cm.vault : e.to === "AMM" ? cm.amm : null;
            return (
              <div key={e.id} className="z-rise flex items-center gap-4 px-5 py-3 transition-colors hover:bg-black/[0.03]">
                <span
                  className={
                    "grid size-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset " +
                    (out ? "bg-z-blue/10 text-z-blue ring-z-blue/25" : "bg-z-mint/10 text-z-mint ring-z-mint/25")
                  }
                >
                  {out ? <ArrowUpRight className="size-4" /> : <ArrowDownLeft className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <Dual
                    className="block truncate text-[13.5px] text-z-ink"
                    human={<><span className="capitalize">{e.kind}</span> · {e.from} → {e.to}</>}
                    chain={
                      <span className="flex items-center gap-1.5 font-mono text-z-blue">
                        {TX_TYPE[e.kind]}
                        <span className="text-z-muted">·</span>
                        {fromAddr ? <AddrLink addr={fromAddr} /> : <span className="text-z-ink">{e.from}</span>}
                        <span className="text-z-muted">→</span>
                        {toAddr ? <AddrLink addr={toAddr} /> : <span className="text-z-ink">{e.to}</span>}
                      </span>
                    }
                  />
                  <Dual
                    className="block font-mono text-[11px] text-z-muted"
                    human={<>{timeAgo(e.secondsAgo + tick)}</>}
                    chain={
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>ledger #{num(e.ledgerIndex)}</span>
                        <HashLink hash={e.txHash} />
                        {e.kind === "fx" && (
                          <span>AMM {cm.pair} · rate {cm.rate} · Permissioned DEX</span>
                        )}
                      </span>
                    }
                  />
                </div>
                <div className="text-right">
                  <div className="tnum font-mono text-[14px] font-medium text-z-ink">{num(e.amount)}</div>
                  <div className="font-mono text-[10.5px] text-z-muted">{e.asset}</div>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
