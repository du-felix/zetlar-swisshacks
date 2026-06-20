import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ExternalLink, Loader2, Play, RefreshCw } from "lucide-react";
import { Panel, Pill } from "../components/primitives";
import { Flywheel } from "../components/Flywheel";
import { getPool, listInvoices, type ApiInvoice } from "../data/api";
import { useAsync } from "../data/useApi";
import { getCapital, getSettlementFeed } from "../data/mock";
import { buildCycleStages, recyclingMultiple, extraArtifacts, explorerUrl, type StageKey } from "../lib/cycle";
import { num, pct, shortHash, usd } from "../lib/format";

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Panel className="min-w-0">
      <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-z-muted">{label}</div>
      <div className="mt-1.5 tnum text-[20px] font-semibold text-z-ink">{value}</div>
      {hint && <div className="mt-0.5 text-[11.5px] text-z-muted">{hint}</div>}
    </Panel>
  );
}

export function CapitalFlywheel() {
  const { data: pool, loading: poolLoading, error: poolError, refetch } = useAsync(getPool);
  const { data: invPage, loading: invLoading } = useAsync(() => listInvoices({}));

  // Example invoices: only those that have entered the cycle.
  const examples = useMemo(
    () => (invPage?.results ?? []).filter((i) => i.status === "financed" || i.status === "settled"),
    [invPage],
  );

  // Default selection: most recent SETTLED (full loop), else most recent financed.
  const defaultId = useMemo(() => {
    const settled = examples.filter((i) => i.status === "settled");
    const pickFrom = settled.length ? settled : examples;
    const sorted = [...pickFrom].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return sorted[0]?.id ?? null;
  }, [examples]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  useEffect(() => { if (selectedId == null && defaultId != null) setSelectedId(defaultId); }, [defaultId, selectedId]);

  const selected: ApiInvoice | null = examples.find((i) => i.id === selectedId) ?? null;
  const stages = useMemo(() => (selected ? buildCycleStages(selected) : MOCK_STAGES), [selected]);
  const artifacts = selected ? extraArtifacts(selected) : [];

  // Play: walk the highlighted token through the active stages once.
  const [activeKey, setActiveKey] = useState<StageKey | null>(null);
  const timer = useRef<number | null>(null);
  function play() {
    if (timer.current) window.clearInterval(timer.current);
    let i = 0;
    setActiveKey(stages[0]?.key ?? null);
    timer.current = window.setInterval(() => {
      i += 1;
      if (i >= stages.length) { window.clearInterval(timer.current!); timer.current = null; return; }
      setActiveKey(stages[i].key);
    }, 700);
  }
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); }, []);

  // Aggregate figures: live pool when seeded, else mock.
  const seeded = !!pool?.seeded;
  const cap = getCapital();
  const tvl = seeded ? Number(pool!.tvl) : cap.facility;
  const deployed = seeded ? Number(pool!.deployed) : cap.vaultDeployed;
  const util = tvl > 0 ? deployed / tvl : 0;
  const multiple = recyclingMultiple(pool ?? null, 6.1);
  const totalRecycled = seeded && pool!.total_financed ? Number(pool!.total_financed) : cap.vaultDeployed * multiple;

  const feed = getSettlementFeed();

  if (poolLoading && !pool) {
    return <Panel className="grid place-items-center py-20 text-z-muted"><Loader2 className="size-5 animate-spin" /></Panel>;
  }

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Vault TVL" value={usd(tvl, { compact: true })} hint={seeded ? "live · XLS-65" : "demo data"} />
        <Kpi label="Deployed" value={usd(deployed, { compact: true })} hint={`${pct(util * 100, 0)} utilized`} />
        <Kpi label="Recycled / yr" value={`${multiple.toFixed(1)}×`} hint="capital reuse" />
        <Kpi label="Put to work" value={usd(totalRecycled, { compact: true })} hint="cumulative advanced" />
      </div>

      {poolError && (
        <Panel className="flex items-center gap-3 text-[13px] text-z-muted">
          <AlertCircle className="size-4 text-z-coral" /> Live pool unavailable — showing demo figures.
          <button onClick={refetch} className="ml-auto text-z-mint hover:underline">Retry</button>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        {/* The ring */}
        <Panel>
          <Flywheel
            stages={stages}
            activeKey={activeKey}
            onSelect={(k) => setActiveKey(k)}
            centerTop={`♻ ${multiple.toFixed(1)}× / yr`}
            centerBottom={`${usd(totalRecycled, { compact: true })} recycled`}
          />
        </Panel>

        {/* Example panel */}
        <Panel pad={false} className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-z-line/50 px-5 py-3.5">
            <RefreshCw className="size-4 text-z-mint" />
            <span className="text-[13px] font-semibold text-z-ink">Follow one loan</span>
            <div className="ml-auto flex items-center gap-2">
              <select
                value={selectedId ?? ""}
                onChange={(e) => { setActiveKey(null); setSelectedId(Number(e.target.value)); }}
                className="max-w-[200px] truncate rounded-lg border border-z-line bg-z-surface px-2 py-1 text-[12.5px] text-z-ink"
                disabled={invLoading || examples.length === 0}
              >
                {examples.length === 0 && <option>{invLoading ? "Loading…" : "No financed invoices"}</option>}
                {examples.map((i) => (
                  <option key={i.id} value={i.id}>{i.reference} · {i.debtor_name} · {i.status}</option>
                ))}
              </select>
              <button onClick={play}
                className="inline-flex items-center gap-1.5 rounded-lg bg-z-mint/10 px-2.5 py-1.5 text-[12px] font-medium text-z-mint hover:bg-z-mint/15">
                <Play className="size-3.5" /> Play
              </button>
            </div>
          </div>

          <ol className="divide-y divide-z-line/50">
            {stages.map((s, i) => (
              <li key={s.key}
                className={`flex items-center gap-3 px-5 py-2.5 text-[12.5px] ${s.key === activeKey ? "bg-z-mint/[0.06]" : ""}`}>
                <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${s.active ? "bg-z-blue/10 text-z-blue" : "bg-black/[0.04] text-z-muted"}`}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-z-ink">{s.caption}</div>
                  <div className="font-mono text-[10.5px] text-z-muted">{s.primitive}</div>
                </div>
                {s.amount != null && (
                  <span className="tnum shrink-0 text-z-ink">
                    {s.asset === "MXNB" ? `${num(Math.round(s.amount))} MXN` : usd(s.amount, { compact: true })}
                  </span>
                )}
                {s.txHash
                  ? <a href={explorerUrl(s.txHash)} target="_blank" rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-z-blue hover:underline">
                      {shortHash(s.txHash)} <ExternalLink className="size-3" />
                    </a>
                  : <span className="w-[64px] shrink-0 text-right text-[11px] text-z-muted">—</span>}
              </li>
            ))}
          </ol>

          {artifacts.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-z-line/50 px-5 py-3">
              {artifacts.map((a) => (
                <span key={a.label} className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.035] px-2.5 py-1 text-[11px] text-z-muted">
                  {a.label}
                  {a.txHash && <a href={explorerUrl(a.txHash)} target="_blank" rel="noreferrer" className="text-z-blue hover:underline">{shortHash(a.txHash)}</a>}
                </span>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* Live settlement feed (reused) */}
      <Panel pad={false} className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-z-line/50 px-5 py-3">
          <Pill tone="mint" dot>live</Pill>
          <span className="text-[12.5px] text-z-muted">RLUSD / MXNB settlement pulse</span>
        </div>
        <ul className="divide-y divide-z-line/50">
          {feed.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[12.5px]">
              <span className="text-z-ink">{e.from} → {e.to}</span>
              <span className="flex items-center gap-3">
                <span className="tnum text-z-muted">{num(e.amount)} {e.asset}</span>
                <a href={explorerUrl(e.txHash)} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-z-blue hover:underline">
                  {shortHash(e.txHash)} <ExternalLink className="size-3" />
                </a>
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

// Fallback stages when no real financed/settled invoice exists (cold demo).
const MOCK_STAGES = buildCycleStagesMock();
function buildCycleStagesMock() {
  // Build from a synthetic settled invoice so the ring is fully populated.
  const fake = {
    id: -1, reference: "INV-DEMO", debtor_name: "John Deere", debtor_country: "US",
    creditor_name: "Aceros de Monterrey", creditor_country: "MX", amount: "96750",
    currency: "USD", status: "settled", due_date: null, advance_rate: "0.80",
    payout_currency: "MXN", financed_amount: "77400", payout_amount: "1440000",
    fx_rate: "18.6", loan_id: "L-DEMO", financing_tx_hash: "DEMOFINANCE0000000000000000000000000000000000000000000000000000",
    fx_tx_hash: "DEMOFX0000000000000000000000000000000000000000000000000000000000",
    receivable_mpt_id: "DEMOMPT", receivable_mint_tx_hash: "DEMOMINT00000000000000000000000000000000000000000000000000000000",
    financed_by: "agent", settlement_tx_hash: "DEMOSETTLE000000000000000000000000000000000000000000000000000000",
    created_at: "2026-06-01T00:00:00Z",
  } as unknown as ApiInvoice;
  return buildCycleStages(fake);
}
