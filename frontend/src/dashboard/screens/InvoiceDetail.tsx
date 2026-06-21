import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Coins,
  ExternalLink,
  FileCheck2,
  FileText,
  Loader2,
  RefreshCw,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Eyebrow, Panel, Pill } from "../components/primitives";
import { UnderwritingReport } from "../components/UnderwritingReport";
import {
  financeInvoice,
  getUnderwriting,
  settleInvoice,
  underwrite,
  type ApiInvoice,
  type FinanceResult,
  type SettleResult,
  type UnderwriteResult,
} from "../data/api";
import { EXPLORER, usd } from "../lib/format";
import { fmtMXN } from "../../lib/format";

const STATUS_TONE: Record<string, "muted" | "mint" | "blue" | "coral" | "amber"> = {
  draft: "muted",
  financed: "mint",
  settled: "blue",
  defaulted: "coral",
  cancelled: "coral",
};
const STATUS_LABEL: Record<string, string> = {
  draft: "Submitted",
  financed: "Advanced",
  settled: "Repaid",
  defaulted: "Defaulted",
  cancelled: "Cancelled",
};

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-z-line bg-z-panel px-4 py-3">
      <div className="text-[10.5px] uppercase tracking-wide text-z-muted">{label}</div>
      <div className={cn("tnum mt-0.5 font-mono text-[15px] font-semibold", accent ? "text-z-mint" : "text-z-ink")}>{value}</div>
    </div>
  );
}

/** One on-chain artifact: label + explorer link to a tx hash. */
function ChainRow({ label, hash, hint }: { label: string; hash?: string | null; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium text-z-ink">{label}</div>
        {hint && <div className="text-[11px] text-z-muted">{hint}</div>}
      </div>
      {hash ? (
        <a
          href={EXPLORER + hash}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-z-blue hover:underline"
        >
          {hash.slice(0, 8)}… <ExternalLink className="size-2.5" />
        </a>
      ) : (
        <span className="shrink-0 font-mono text-[11px] text-z-muted">pending</span>
      )}
    </div>
  );
}

export function InvoiceDetail({
  invoice,
  onBack,
  onChanged,
}: {
  invoice: ApiInvoice;
  onBack: () => void;
  onChanged?: () => void;
}) {
  const [inv, setInv] = useState<ApiInvoice>(invoice);
  const [report, setReport] = useState<UnderwriteResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [financing, setFinancing] = useState(false);
  const [financed, setFinanced] = useState<FinanceResult | null>(null);
  const [settling, setSettling] = useState(false);
  const [settled, setSettled] = useState<SettleResult | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);
    getUnderwriting(inv.id)
      .then((r) => { if (alive) setReport(r); })
      .catch((e) => { if (alive) setErr(e?.message ?? "Failed to load"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [inv.id]);

  const rerun = async () => {
    setRunning(true); setErr(null); setSaved(false);
    try { const r = await underwrite(inv.id); setReport(r); setSaved(true); onChanged?.(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Underwriting failed"); }
    finally { setRunning(false); }
  };
  const runFin = async () => {
    setFinancing(true); setErr(null);
    try { const r = await financeInvoice(inv.id); setFinanced(r); setInv(r.invoice); onChanged?.(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Financing failed"); }
    finally { setFinancing(false); }
  };
  const runSettle = async () => {
    setSettling(true); setErr(null);
    try { const r = await settleInvoice(inv.id); setSettled(r); setInv(r.invoice); onChanged?.(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Settlement failed"); }
    finally { setSettling(false); }
  };

  const decisionTone =
    report?.decision === "APPROVE" ? "mint" : report?.decision === "REVIEW" ? "amber" : "coral";
  const fx = inv.fx_rate ? Number(inv.fx_rate) : null;

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            onClick={onBack}
            className="mb-2 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-z-muted transition-colors hover:text-z-ink"
          >
            <ArrowLeft className="size-3" /> Pipeline
          </button>
          <div className="flex items-center gap-3">
            <h2 className="text-[22px] font-semibold tracking-tight text-z-ink">{inv.creditor_name}</h2>
            <span className="text-z-muted">→</span>
            <span className="text-[16px] text-z-ink">{inv.debtor_name}</span>
          </div>
          <div className="mt-1 flex items-center gap-2 font-mono text-[11.5px] text-z-muted">
            <span>{inv.reference}</span>
            <span>·</span>
            <span>{inv.creditor_country} → {inv.debtor_country}</span>
            {inv.due_date && (<><span>·</span><span>due {inv.due_date}</span></>)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone={STATUS_TONE[inv.status] ?? "muted"}>{STATUS_LABEL[inv.status] ?? inv.status}</Pill>
          {report && <Pill tone={decisionTone as "mint"}>{report.decision}</Pill>}
        </div>
      </div>

      {/* summary tiles */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Face value" value={usd(Number(inv.amount))} accent />
        <Stat label="Advance rate" value={Number(inv.advance_rate) > 0 ? `${(Number(inv.advance_rate) * 100).toFixed(0)}%` : "—"} />
        <Stat label="Advanced" value={inv.financed_amount ? usd(Number(inv.financed_amount)) : "—"} />
        <Stat label="Payout" value={inv.payout_amount ? (inv.payout_currency === "MXN" ? fmtMXN(Number(inv.payout_amount)) : `${usd(Number(inv.payout_amount))} ${inv.payout_currency}`) : `— ${inv.payout_currency}`} />
      </div>

      {/* status banners */}
      {err && (
        <div className="flex items-start gap-2 rounded-lg bg-z-coral/10 px-3 py-2 text-[12.5px] text-z-coral">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />{err}
        </div>
      )}
      {financed && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-z-mint/10 px-3 py-2.5 text-[13px] text-z-mint">
          <Check className="size-4" /> Advanced on-chain — {usd(Number(financed.principal_usd))} released.
          <a href={financed.loan.explorer_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[11.5px] underline">
            loan {financed.loan.tx_hash.slice(0, 10)}… <ArrowUpRight className="size-3" />
          </a>
        </div>
      )}
      {settled && (
        <div className="flex flex-col gap-1.5 rounded-lg bg-z-blue/10 px-3 py-2.5 text-[12.5px] text-z-blue">
          <div className="flex items-center gap-2 font-medium"><Coins className="size-4" /> Settled — true sale, buyer paid the factor.</div>
          <div className="flex items-center justify-between gap-2">
            <span>Buyer → factor</span>
            <a href={`${EXPLORER}${settled.buyer_payment_tx_hash}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono tabular-nums underline">
              {usd(Number(settled.buyer_paid_usd))} <ArrowUpRight className="size-3" />
            </a>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Loan repaid → vault + yield</span>
            <a href={settled.explorer_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono tabular-nums underline">
              {usd(Number(settled.repayment_usd))} <ArrowUpRight className="size-3" />
            </a>
          </div>
          {Number(settled.holdback_usd) > 0 && (
            <div className="flex items-center justify-between gap-2">
              <span>Holdback → seller</span>
              {settled.holdback_explorer_url ? (
                <a href={settled.holdback_explorer_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono tabular-nums underline">
                  {usd(Number(settled.holdback_usd))} <ArrowUpRight className="size-3" />
                </a>
              ) : (
                <span className="font-mono tabular-nums">{usd(Number(settled.holdback_usd))}</span>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* left: the whole risk assessment */}
        <div className="space-y-5 lg:col-span-2">
          {loading ? (
            <Panel className="flex items-center justify-center gap-2 py-16 text-[13px] text-z-muted">
              <Loader2 className="size-4 animate-spin" /> Loading assessment…
            </Panel>
          ) : report ? (
            <UnderwritingReport r={report} />
          ) : (
            <Panel className="py-16 text-center text-[13px] text-z-muted">No assessment yet — run underwriting.</Panel>
          )}
        </div>

        {/* right rail: actions + on-chain trail */}
        <div className="space-y-5 self-start lg:sticky lg:top-6">
          {/* actions */}
          <Panel>
            <Eyebrow>Operator actions</Eyebrow>
            {saved && (
              <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-z-mint">
                <Check className="size-3.5" /> Saved — re-run to recompute anytime.
              </div>
            )}
            <div className="mt-3 flex flex-col gap-2">
              <button
                onClick={rerun}
                disabled={running || financing || settling}
                className="flex items-center justify-center gap-2 rounded-xl border border-z-line bg-z-panel py-2.5 text-[13px] font-medium text-z-ink transition-colors hover:bg-z-panel2 disabled:opacity-50"
              >
                {running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} {report ? "Re-run underwriting" : "Run underwriting"}
              </button>
              {inv.status === "draft" && !financed && (
                <button
                  onClick={runFin}
                  disabled={financing || running}
                  className="flex items-center justify-center gap-2 rounded-xl bg-z-mint py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0c8d6e] disabled:opacity-50"
                >
                  {financing ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />} Finance on-chain
                </button>
              )}
              {(inv.status === "financed" || financed) && !settled && (
                <button
                  onClick={runSettle}
                  disabled={settling || running}
                  className="flex items-center justify-center gap-2 rounded-xl bg-z-blue py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#1e54d4] disabled:opacity-50"
                >
                  {settling ? <Loader2 className="size-4 animate-spin" /> : <Coins className="size-4" />} Settle (buyer repaid)
                </button>
              )}
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-z-muted">
              Financing originates the XLS-66 loan on Devnet; settling repays it to the vault with lender yield. Both are real on-chain transactions.
            </p>
          </Panel>

          {/* on-chain trail */}
          <Panel pad={false} className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-z-line px-5 py-3.5">
              <FileText className="size-4 text-z-blue" />
              <span className="text-[14px] font-semibold text-z-ink">On-chain trail</span>
            </div>
            <div className="divide-y divide-z-line px-5 py-1">
              <ChainRow label="Invoice anchored" hint="tamper-evident attestation" hash={inv.attestation_tx_hash} />
              <ChainRow label="Receivable minted" hint="MPT receivable token" hash={inv.receivable_mint_tx_hash} />
              <ChainRow label="Financing contract" hint="offered to the buyer" hash={inv.contract_tx_hash} />
              <ChainRow
                label="Buyer acceptance"
                hint={inv.contract_accepted ? "accepted on-chain" : "awaiting buyer"}
                hash={inv.contract_accept_tx_hash}
              />
              <ChainRow label="Advance originated" hint={inv.loan_id ? `loan ${inv.loan_id.slice(0, 10)}…` : "XLS-66 loan"} hash={inv.financing_tx_hash} />
              {fx != null && <ChainRow label="USD → MXN (AMM)" hint={`fx ${fx.toFixed(4)}`} hash={inv.fx_tx_hash} />}
              <ChainRow label="Settlement" hint="loan repaid → vault" hash={inv.settlement_tx_hash} />
              {inv.status === "defaulted" && <ChainRow label="Default recorded" hint="written to credit history" hash={inv.default_tx_hash} />}
            </div>
            {inv.contract_accepted && (
              <div className="flex items-center gap-2 border-t border-z-line bg-z-mint/5 px-5 py-2.5 text-[11.5px] text-z-mint">
                <FileCheck2 className="size-3.5" /> Buyer accepted the financing contract on-chain.
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
