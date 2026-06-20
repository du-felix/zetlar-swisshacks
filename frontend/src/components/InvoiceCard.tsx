import { type ReactNode } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  CheckCircle2,
  Coins,
  Landmark,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Zap,
} from "lucide-react";

import {
  type AssessResult,
  type FinanceResult,
  type Invoice,
  type RiskAssessment,
  type SettleResult,
} from "@/lib/api";
import { acctUrl, fmtMoney, fmtMXN, fmtUSD, shortHash, shortId, txUrl } from "@/lib/format";
import { RiskPanel } from "@/components/RiskPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function StatusBadge({ status }: { status: Invoice["status"] }) {
  if (status === "financed")
    return (
      <Badge variant="success">
        <BadgeCheck data-icon="inline-start" />
        Advanced
      </Badge>
    );
  if (status === "settled")
    return (
      <Badge variant="secondary">
        <CheckCircle2 data-icon="inline-start" />
        Settled
      </Badge>
    );
  if (status === "cancelled") return <Badge variant="outline">Cancelled</Badge>;
  return <Badge variant="outline">Outstanding</Badge>;
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

function ProofBox({
  icon,
  title,
  hash,
  explorerUrl,
  tone = "default",
  children,
}: {
  icon: ReactNode;
  title: string;
  hash?: string;
  explorerUrl?: string;
  tone?: "default" | "fx" | "settle";
  children: ReactNode;
}) {
  const ring =
    tone === "fx"
      ? "border-primary/30 bg-primary/5"
      : tone === "settle"
        ? "border-success/30 bg-success/5"
        : "bg-muted/40";
  return (
    <div className={`rounded-lg border p-4 ${ring}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">{icon}{title}</span>
        {hash && (
          <a
            href={explorerUrl ?? txUrl(hash)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            View on XRPL
            <ArrowUpRight className="size-3.5" />
          </a>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5">{children}</dl>
    </div>
  );
}

export function InvoiceCard({
  invoice,
  financeResult,
  settleResult,
  assessment,
  pending,
  onFinance,
  onSettle,
  onRiskUpdated,
}: {
  invoice: Invoice;
  financeResult?: FinanceResult;
  settleResult?: SettleResult;
  assessment?: RiskAssessment;
  pending: "finance" | "settle" | null;
  onFinance: (id: number) => void;
  onSettle: (id: number) => void;
  onRiskUpdated?: (r: AssessResult) => void;
}) {
  const amount = Number(invoice.amount);
  const advanceRate = Number(invoice.advance_rate);
  const advanceUsd = Number(invoice.financed_amount ?? amount * advanceRate);
  const feePct = (1 - advanceRate) * 100;
  const payoutCur = invoice.payout_currency;

  const isDraft = invoice.status === "draft";
  const isFinanced = invoice.status === "financed";
  const isSettled = invoice.status === "settled";
  const declined = assessment?.decision === "DECLINE";

  const loanHash = financeResult?.loan.tx_hash || invoice.financing_tx_hash;
  const loanId = financeResult?.loan.loan_id || invoice.loan_id;
  const fxHash = financeResult?.fx?.tx_hash || invoice.fx_tx_hash;
  const settleHash = settleResult?.repayment_tx_hash || invoice.settlement_tx_hash;
  const payoutAmount = financeResult?.payout_amount ?? invoice.payout_amount ?? String(advanceUsd);
  const fxLeg = financeResult?.fx;
  const fxRate = fxLeg?.effective_rate ?? invoice.fx_rate;

  const mptId = financeResult?.receivable?.mpt_issuance_id || invoice.receivable_mpt_id;
  const mptExplorer =
    financeResult?.receivable?.explorer_url ?? (mptId ? acctUrl(mptId) : undefined);

  const dueDate = invoice.due_date
    ? new Date(invoice.due_date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="text-base">Invoice {invoice.reference}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-1.5">
              <span>🇲🇽 {invoice.creditor_name}</span>
              <span className="text-muted-foreground/60">→</span>
              <span>🇺🇸 {invoice.debtor_name}</span>
              {dueDate && <span className="text-muted-foreground/80">· due {dueDate}</span>}
            </CardDescription>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <StatusBadge status={invoice.status} />
            {mptId &&
              (mptExplorer ? (
                <a href={mptExplorer} target="_blank" rel="noreferrer">
                  <Badge variant="outline" className="gap-1 font-normal text-muted-foreground hover:text-foreground">
                    <Coins className="size-3" />
                    Tokenized · XLS-33
                  </Badge>
                </a>
              ) : (
                <Badge variant="outline" className="gap-1 font-normal text-muted-foreground">
                  <Coins className="size-3" />
                  Tokenized · XLS-33
                </Badge>
              ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">Invoice amount</span>
            <span className="text-2xl font-semibold tabular-nums">{fmtUSD(amount)}</span>
          </div>
          <div className="flex flex-col gap-1 sm:items-end">
            <span className="text-sm text-muted-foreground">
              {isDraft ? "You get today (95%)" : "You received"}
            </span>
            <span className="text-2xl font-semibold tabular-nums text-success">
              {isDraft
                ? fmtUSD(advanceUsd)
                : fmtMoney(payoutAmount, payoutCur, payoutCur === "MXN" ? 0 : 2)}
            </span>
            <Badge variant="outline" className="font-normal">
              Payout: {payoutCur === "MXN" ? "🇲🇽 MXN (on-chain FX)" : "🇺🇸 USD"}
            </Badge>
          </div>
        </div>

        {isDraft && !declined && (
          <p className="text-xs text-muted-foreground">
            Fee {fmtUSD(amount - advanceUsd)} ({feePct.toFixed(0)}%) · rate set by the risk engine · the 5% holdback
            is released when the buyer settles. Advance is drawn from the lender pool and paid in seconds.
          </p>
        )}

        {/* Instant underwriting (XLS risk engine) — only while awaiting financing. */}
        {isDraft && assessment && (
          <RiskPanel
            invoiceId={invoice.id}
            assessment={assessment}
            onUpdated={onRiskUpdated ?? (() => {})}
          />
        )}

        {/* --- On-chain proof (financed / settled) --- */}
        {(isFinanced || isSettled) && (
          <div className="flex flex-col gap-3 pt-1">
            <ProofBox
              icon={<Layers className="size-4 text-primary" />}
              title="Advance · XLS-66 loan from lender pool"
              hash={loanHash}
            >
              <Detail label="Principal advanced" value={fmtUSD(advanceUsd)} />
              <Detail
                label="Network"
                value={`XRPL ${invoice.status === "draft" ? "" : "Devnet"}`}
              />
              {loanId && (
                <Detail
                  label="Loan object"
                  value={<span className="font-mono text-xs">{shortId(loanId)}</span>}
                />
              )}
              {loanHash && (
                <Detail
                  label="Tx"
                  value={<span className="font-mono text-xs">{shortHash(loanHash)}</span>}
                />
              )}
            </ProofBox>

            {payoutCur === "MXN" && (fxHash || fxLeg) && (
              <ProofBox
                icon={<Coins className="size-4 text-primary" />}
                title="On-chain FX · USD → MXN (AMM)"
                hash={fxHash}
                tone="fx"
              >
                <Detail label="Delivered" value={fmtMXN(payoutAmount, 2)} />
                {fxRate && (
                  <Detail
                    label="Rate"
                    value={<span className="tabular-nums">{Number(fxRate).toFixed(2)} MXN/USD</span>}
                  />
                )}
                {fxLeg && (
                  <Detail
                    label="vs. a bank"
                    value={
                      <span className="text-success">+{fmtMXN(fxLeg.extra_mxn_vs_bank, 0)}</span>
                    }
                  />
                )}
                {fxHash && (
                  <Detail
                    label="Tx"
                    value={<span className="font-mono text-xs">{shortHash(fxHash)}</span>}
                  />
                )}
              </ProofBox>
            )}

            {isSettled && settleHash && (
              <ProofBox
                icon={<CheckCircle2 className="size-4 text-success" />}
                title="Settled · loan repaid → lenders earned yield"
                hash={settleHash}
                tone="settle"
              >
                {settleResult?.repayment_usd && (
                  <Detail label="Repaid to pool" value={fmtUSD(settleResult.repayment_usd)} />
                )}
                {settleResult?.pool_tvl_after && (
                  <Detail label="Pool TVL after" value={fmtUSD(settleResult.pool_tvl_after)} />
                )}
                <Detail
                  label="Tx"
                  value={<span className="font-mono text-xs">{shortHash(settleHash)}</span>}
                />
                <Detail label="Status" value={<span className="text-success">validated ✓</span>} />
              </ProofBox>
            )}
          </div>
        )}
      </CardContent>

      <CardFooter>
        {isDraft &&
          (declined ? (
            <Button size="lg" variant="destructive" className="w-full sm:w-auto" disabled>
              <ShieldAlert data-icon="inline-start" />
              Not eligible for financing
            </Button>
          ) : (
            <Button
              size="lg"
              className="w-full sm:w-auto"
              disabled={pending !== null}
              onClick={() => onFinance(invoice.id)}
            >
              {pending === "finance" ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <Zap data-icon="inline-start" />
              )}
              {pending === "finance"
                ? "Advancing on XRPL…"
                : assessment?.decision === "REVIEW"
                  ? "Approve & get paid today"
                  : "Get paid today"}
            </Button>
          ))}
        {isFinanced && (
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Landmark className="size-4" />
              Awaiting buyer payment at maturity
            </span>
            <Button
              variant="outline"
              disabled={pending !== null}
              onClick={() => onSettle(invoice.id)}
            >
              {pending === "settle" ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <RefreshCw data-icon="inline-start" />
              )}
              {pending === "settle" ? "Settling…" : "Buyer settles invoice"}
            </Button>
          </div>
        )}
        {isSettled && (
          <span className="flex items-center gap-1.5 text-sm font-medium text-success">
            <CheckCircle2 className="size-4" />
            Cycle complete — exporter paid, lenders repaid with yield.
          </span>
        )}
      </CardFooter>
    </Card>
  );
}
