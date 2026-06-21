import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Coins, Percent, Repeat, Timer, TrendingUp } from "lucide-react";
import { Eyebrow, Metric, Panel, Pill, ProgressBar, Dual, ChainOnly, HashLink, AddrLink } from "../components/primitives";
import { AreaSpark } from "../components/charts";
import { getOverview, getSettlementFeed } from "../data/mock";
import { getInvoiceStats, getPool } from "../data/api";
import { useAsync } from "../data/useApi";
import { num, pct, timeAgo, usd } from "../lib/format";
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

/** Compact stat tile for the traction strip — value + caption + a live/indicative pill. */
function Tile({
  label,
  value,
  caption,
  live,
}: {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  live: boolean;
}) {
  return (
    <div className="rounded-xl border border-z-line/50 bg-z-base/40 px-4 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <Eyebrow>{label}</Eyebrow>
        {live ? (
          <Pill tone="mint" dot>on-chain · Devnet</Pill>
        ) : (
          <Pill tone="amber">indicative</Pill>
        )}
      </div>
      <div className="mt-2 tnum font-mono text-[22px] font-semibold leading-none text-z-ink">{value}</div>
      {caption && <div className="mt-1.5 text-[11.5px] text-z-muted">{caption}</div>}
    </div>
  );
}

export function Overview() {
  const o = getOverview();
  const feed = getSettlementFeed();
  const tick = useTick(1000);
  const { data: pool } = useAsync(getPool);
  const { data: stats } = useAsync(getInvoiceStats);
  const live = pool?.seeded ? pool : null;
  const cm = chainMeta(pool);

  // Hero KPIs read from the live XLS-65 vault when seeded; mock projection otherwise.
  const capitalDeployed = live ? Number(live.deployed) : o.capitalDeployed;
  const facility = live ? Number(live.tvl) : o.facility;
  const vaultHeadroom = live ? Number(live.available) : o.vaultHeadroom;
  const liveAdvances = live ? live.invoices_financed! : o.liveAdvances;
  const outstanding = live ? Number(live.total_financed) : o.outstanding;
  const util = facility ? capitalDeployed / facility : 0;

  // --- traction strip (real data only) --------------------------------------
  // Prefer the on-chain vault (XLS-65) when seeded; otherwise the persisted
  // invoice business state from the DB. Both are real — never the mock layer.
  const bs = stats?.by_status ?? {};
  const financedCount = bs.financed?.count ?? 0;
  const settledCount = bs.settled?.count ?? 0;
  const defaultedCount = bs.defaulted?.count ?? 0;
  // Cumulative count of advances ever originated (financed + settled + defaulted).
  const everFinanced = financedCount + settledCount + defaultedCount;

  // Traction is "live" only when it comes from the on-chain pool; the DB-derived
  // figures are real but get the same "indicative" label the hero uses off-chain.
  const tractionLive = !!live;
  const advancesCount = live ? live.invoices_financed! : everFinanced;
  const totalAdvanced = live
    ? Number(live.total_financed)
    : stats
      ? (bs.financed?.amount ? Number(bs.financed.amount) : 0)
        + (bs.settled?.amount ? Number(bs.settled.amount) : 0)
        + (bs.defaulted?.amount ? Number(bs.defaulted.amount) : 0)
      : null;
  const recycledCount = live ? live.invoices_settled! : settledCount;
  // Realized default rate only when derivable from the DB (count of ever-financed > 0).
  const defaultRate = !live && everFinanced > 0 ? (defaultedCount / everFinanced) * 100 : null;

  // Unit economics. The discount fee is a fixed product constant (risk.weights
  // DEFAULT_DISCOUNT_RATE = 0.03). The net lender spread is not exposed on the
  // pool API, so it stays indicative (mock projection).
  const DISCOUNT_FEE_PCT = 3.0; // 3% of face for the ~60-day term
  const netSpreadPct = o.weightedYield; // indicative — not live on getPool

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

      {/* traction strip — seed-pitch substance, from real data only */}
      <Panel pad={false} className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-z-line/50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="size-4 text-z-mint" />
            <span className="text-[14px] font-semibold text-z-ink">Traction</span>
            <span className="text-[12px] text-z-muted">
              · {tractionLive ? "settled on-chain" : "from persisted business state"}
            </span>
          </div>
          <Pill tone={tractionLive ? "mint" : "amber"} dot={tractionLive}>
            {tractionLive ? "on-chain · Devnet" : "indicative"}
          </Pill>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
          <Tile
            label="Invoices financed"
            value={num(advancesCount)}
            caption={tractionLive ? "originated as XLS-66 loans" : "advances originated to date"}
            live={tractionLive}
          />
          <Tile
            label="Total advanced"
            value={totalAdvanced != null ? usd(totalAdvanced, { compact: true }) : "—"}
            caption="principal deployed into receivables"
            live={tractionLive}
          />
          <Tile
            label="Capital recycled"
            value={num(recycledCount)}
            caption="advances repaid → redeployable"
            live={tractionLive}
          />
          {defaultRate != null ? (
            <Tile
              label="Realized default rate"
              value={pct(defaultRate)}
              caption={`${num(defaultedCount)} of ${num(everFinanced)} ever financed`}
              live={false}
            />
          ) : (
            <Tile
              label="Realized default rate"
              value="—"
              caption={tractionLive ? "no defaults recorded on-chain" : "no defaults on the book yet"}
              live={tractionLive}
            />
          )}
        </div>

        {/* unit economics — how we make money */}
        <div className="border-t border-z-line/50 px-5 py-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Eyebrow>How we make money</Eyebrow>
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-lg bg-z-bronze/10 text-z-bronze ring-1 ring-inset ring-z-bronze/25">
                <Percent className="size-3.5" />
              </span>
              <div>
                <div className="tnum font-mono text-[15px] font-semibold text-z-ink">{pct(DISCOUNT_FEE_PCT)}</div>
                <div className="text-[11px] text-z-muted">discount fee · face / ~60-day term</div>
              </div>
              <Pill tone="muted">fixed</Pill>
            </div>
            <div className="flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-lg bg-z-mint/10 text-z-mint ring-1 ring-inset ring-z-mint/25">
                <Coins className="size-3.5" />
              </span>
              <div>
                <div className="tnum font-mono text-[15px] font-semibold text-z-ink">{pct(netSpreadPct)}</div>
                <div className="text-[11px] text-z-muted">net lender spread · annualized</div>
              </div>
              <Pill tone="amber">indicative</Pill>
            </div>
          </div>
        </div>
      </Panel>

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
          <div className="flex items-center gap-2">
            {/* The corridor feed is a sample visualization, not the live ledger. */}
            <Pill tone="amber">indicative</Pill>
            <Dual
              human={<Pill tone="blue"><Timer className="size-3" /> {o.avgTimeToCashMins} min avg</Pill>}
              chain={<Pill tone="blue" dot>ledger #{num(cm.latestLedger)}</Pill>}
            />
          </div>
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
