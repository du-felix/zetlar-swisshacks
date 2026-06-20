import { type ReactNode, useEffect, useState } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  CheckCircle2,
  Coins,
  HandCoins,
  Landmark,
  Layers,
  Loader2,
  MailCheck,
  PieChart,
  RefreshCw,
  ShieldAlert,
  Undo2,
  Wallet,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import {
  api,
  type AssessResult,
  type FinanceResult,
  type Invoice,
  type Offer,
  type RiskAssessment,
  type SettleResult,
} from "@/lib/api";
import {
  acctUrl,
  fmtMoney,
  fmtMXN,
  fmtUSD,
  shortHash,
  shortId,
  txUrl,
} from "@/lib/format";
import { OfferCard } from "@/components/OfferCard";
import { RiskPanel } from "@/components/RiskPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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

/**
 * Tokenized collateral — the receivable is minted into shares (an MPT); a
 * risk-priced fraction is escrowed to the lender pool as collateral while the
 * exporter keeps the rest as retained interest (skin in the game). On repayment
 * the escrowed shares release back to the exporter; on default the pool claims
 * them. Compact, secondary section — lives below the on-chain proof.
 */
function CollateralSection({
  invoice,
  onInvoiceUpdated,
}: {
  invoice: Invoice;
  onInvoiceUpdated?: (inv: Invoice) => void;
}) {
  const [busy, setBusy] = useState<"tokenize" | "release" | "claim" | null>(null);
  const status = invoice.collateral_status;
  const issuanceId = invoice.token_issuance_id;
  const pledged = invoice.pledged_shares;
  const retained = invoice.retained_shares;
  const total = invoice.total_shares || pledged + retained || 100;
  const pledgedPct = total > 0 ? (pledged / total) * 100 : 0;

  async function onTokenize() {
    setBusy("tokenize");
    try {
      const res = await api.tokenizeInvoice(invoice.id);
      onInvoiceUpdated?.(res.invoice);
      toast.success("Receivable tokenized & pledged", {
        description: `${res.pledged_shares} of ${res.total_shares} shares escrowed to the pool · you keep ${res.retained_shares}.`,
      });
    } catch (e) {
      toast.error("Tokenize failed", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(null);
    }
  }

  async function onRelease() {
    setBusy("release");
    try {
      const res = await api.releaseCollateral(invoice.id);
      onInvoiceUpdated?.(res.invoice);
      toast.success("Collateral released to exporter", {
        description: `${res.released_shares} shares returned.`,
        action: { label: "View on XRPL", onClick: () => window.open(res.explorer_url, "_blank") },
      });
    } catch (e) {
      toast.error("Release failed", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(null);
    }
  }

  async function onClaim() {
    setBusy("claim");
    try {
      const res = await api.claimCollateral(invoice.id);
      onInvoiceUpdated?.(res.invoice);
      toast.success("Collateral claimed by pool", {
        description: `${res.claimed_shares} shares moved to the pool.`,
        action: { label: "View on XRPL", onClick: () => window.open(res.explorer_url, "_blank") },
      });
    } catch (e) {
      toast.error("Claim failed", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(null);
    }
  }

  const header = (
    <span className="flex items-center gap-1.5 text-sm font-medium">
      <PieChart className="size-4 text-muted-foreground" />
      Collateral
    </span>
  );

  // Not yet tokenized — invite the exporter to mint + pledge.
  if (status === "none") {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-dashed bg-muted/40 p-4">
        {header}
        <p className="text-xs text-muted-foreground">
          Mint the receivable into 100 shares, pledge a fraction to the pool, keep the rest.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="w-full sm:w-auto"
          disabled={busy !== null}
          onClick={onTokenize}
        >
          {busy === "tokenize" ? (
            <Loader2 data-icon="inline-start" className="animate-spin" />
          ) : (
            <Coins data-icon="inline-start" />
          )}
          {busy === "tokenize" ? "Tokenizing on XRPL…" : "Tokenize & pledge as collateral"}
        </Button>
      </div>
    );
  }

  // Released / claimed — terminal states, show a badge + tx link.
  if (status === "released" || status === "claimed") {
    const claimed = status === "claimed";
    const hash = invoice.collateral_tx_hash;
    return (
      <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-4">
        <div className="flex items-center justify-between gap-2">
          {header}
          {hash && (
            <a
              href={txUrl(hash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              View on XRPL
              <ArrowUpRight className="size-3.5" />
            </a>
          )}
        </div>
        <Badge variant={claimed ? "outline" : "success"} className="w-fit font-normal">
          {claimed ? (
            <>
              <HandCoins data-icon="inline-start" />
              Collateral claimed by pool
            </>
          ) : (
            <>
              <Undo2 data-icon="inline-start" />
              Collateral released to exporter
            </>
          )}
        </Badge>
      </div>
    );
  }

  // Pledged — show the split, the issuance id, the pledge tx, and the actions.
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4">
      <div className="flex items-center justify-between gap-2">
        {header}
        {invoice.pledge_tx_hash && (
          <a
            href={txUrl(invoice.pledge_tx_hash)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Pledge tx
            <ArrowUpRight className="size-3.5" />
          </a>
        )}
      </div>

      {/* Two-segment split bar: pledged to the pool vs. retained by the exporter. */}
      <div className="flex flex-col gap-1.5">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
          <div
            className="bg-primary"
            style={{ width: `${pledgedPct}%` }}
            title={`${pledged} shares pledged`}
          />
          <div
            className="bg-success"
            style={{ width: `${100 - pledgedPct}%` }}
            title={`${retained} shares retained`}
          />
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="inline-block size-2 rounded-full bg-primary" />
            Pledged <span className="font-medium tabular-nums text-foreground">{pledged}</span>
          </span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="inline-block size-2 rounded-full bg-success" />
            Kept{" "}
            <span className="font-medium tabular-nums text-foreground">{retained}</span> · your
            retained interest (skin in the game)
          </span>
        </div>
      </div>

      {issuanceId && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">Issuance</span>
          {invoice.escrow_owner_address ? (
            <a
              href={acctUrl(invoice.escrow_owner_address)}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-primary hover:underline"
            >
              {shortId(issuanceId)}
            </a>
          ) : (
            <span className="font-mono">{shortId(issuanceId)}</span>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={onRelease}
          >
            {busy === "release" ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Undo2 data-icon="inline-start" />
            )}
            Release (repaid)
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={onClaim}
          >
            {busy === "claim" ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <HandCoins data-icon="inline-start" />
            )}
            Claim (defaulted)
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Release only unlocks after the maturity / lock window (~60s).
        </p>
      </div>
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
  onInvoiceUpdated,
}: {
  invoice: Invoice;
  financeResult?: FinanceResult;
  settleResult?: SettleResult;
  assessment?: RiskAssessment;
  pending: "finance" | "settle" | null;
  onFinance: (id: number) => void;
  onSettle: (id: number) => void;
  onRiskUpdated?: (r: AssessResult) => void;
  onInvoiceUpdated?: (inv: Invoice) => void;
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

  // The risk-priced offer (DRAFT only). Best-effort: if it fails to load we fall
  // back to the plain finance button below.
  const [offer, setOffer] = useState<Offer | null>(null);
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerFailed, setOfferFailed] = useState(false);

  useEffect(() => {
    if (!isDraft) return;
    let alive = true;
    setOfferLoading(true);
    setOfferFailed(false);
    api
      .getOffer(invoice.id)
      .then((o) => alive && setOffer(o))
      .catch(() => alive && setOfferFailed(true))
      .finally(() => alive && setOfferLoading(false));
    return () => {
      alive = false;
    };
  }, [isDraft, invoice.id]);

  const loanHash = financeResult?.loan.tx_hash || invoice.financing_tx_hash;
  const loanId = financeResult?.loan.loan_id || invoice.loan_id;
  const fxHash = financeResult?.fx?.tx_hash || invoice.fx_tx_hash;
  const settleHash = settleResult?.repayment_tx_hash || invoice.settlement_tx_hash;
  const payoutAmount = financeResult?.payout_amount ?? invoice.payout_amount ?? String(advanceUsd);
  const fxLeg = financeResult?.fx;
  const fxRate = fxLeg?.effective_rate ?? invoice.fx_rate;

  // Collection (notified factoring) + holdback release.
  const collectionAccount = financeResult?.collection_account || invoice.collection_account;
  const holdbackReleased =
    settleResult?.holdback_released ?? invoice.holdback_amount ?? null;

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
          <StatusBadge status={invoice.status} />
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">Invoice amount</span>
            <span className="text-2xl font-semibold tabular-nums">{fmtUSD(amount)}</span>
          </div>
          {/* On DRAFT the OfferCard owns the "you get today" headline; here we show
              it only once financing has happened. */}
          {!isDraft && (
            <div className="flex flex-col gap-1 sm:items-end">
              <span className="text-sm text-muted-foreground">You received</span>
              <span className="text-2xl font-semibold tabular-nums text-success">
                {fmtMoney(payoutAmount, payoutCur, payoutCur === "MXN" ? 0 : 2)}
              </span>
              <Badge variant="outline" className="font-normal">
                Payout: {payoutCur === "MXN" ? "🇲🇽 MXN (on-chain FX)" : "🇺🇸 USD"}
              </Badge>
            </div>
          )}
          {/* Fallback headline when DRAFT but the offer couldn't load. */}
          {isDraft && offerFailed && !declined && (
            <div className="flex flex-col gap-1 sm:items-end">
              <span className="text-sm text-muted-foreground">You get today (95%)</span>
              <span className="text-2xl font-semibold tabular-nums text-success">
                {fmtUSD(advanceUsd)}
              </span>
              <Badge variant="outline" className="font-normal">
                Payout: {payoutCur === "MXN" ? "🇲🇽 MXN (on-chain FX)" : "🇺🇸 USD"}
              </Badge>
            </div>
          )}
        </div>

        {isDraft && offerFailed && !declined && (
          <p className="text-xs text-muted-foreground">
            Fee {fmtUSD(amount - advanceUsd)} ({feePct.toFixed(0)}%) · rate set by the risk engine · the 5% holdback
            is released when the buyer settles. Advance is drawn from the lender pool and paid in seconds.
          </p>
        )}

        {/* Instant underwriting (XLS risk engine) — only while awaiting financing.
            Kept ABOVE the offer so the score justifies the price. */}
        {isDraft && assessment && (
          <RiskPanel
            invoiceId={invoice.id}
            assessment={assessment}
            onUpdated={onRiskUpdated ?? (() => {})}
          />
        )}

        {/* The risk-priced offer (the "aha"). Replaces the old plain finance button. */}
        {isDraft && offerLoading && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-5">
            <Skeleton className="mb-4 h-4 w-40" />
            <Skeleton className="mb-2 h-10 w-56" />
            <Skeleton className="mb-5 h-3 w-32" />
            <Skeleton className="h-11 w-full" />
          </div>
        )}
        {isDraft && offer && (
          <OfferCard
            offer={offer}
            pending={pending === "finance"}
            onAccept={() => onFinance(invoice.id)}
          />
        )}

        {/* --- Collection: per-invoice virtual account (notified factoring) --- */}
        {isFinanced && collectionAccount && (
          <div className="flex flex-col gap-2 rounded-lg border border-dashed bg-muted/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Banknote className="size-4 text-muted-foreground" />
                Collection account
              </span>
              {invoice.notice_sent !== false && (
                <Badge variant="outline" className="font-normal">
                  <MailCheck data-icon="inline-start" />
                  Notice sent
                </Badge>
              )}
            </div>
            <span className="font-mono text-sm">{collectionAccount}</span>
            <p className="text-xs text-muted-foreground">
              Notice of assignment sent to the buyer — they remit here.
            </p>
          </div>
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
                {holdbackReleased != null && (
                  <Detail
                    label="Holdback released to your bank"
                    value={<span className="text-success">{fmtUSD(holdbackReleased)}</span>}
                  />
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

        {/* --- Tokenized collateral (per-invoice MPT split into shares) --- */}
        {(isFinanced || isSettled || invoice.collateral_status !== "none") && (
          <CollateralSection invoice={invoice} onInvoiceUpdated={onInvoiceUpdated} />
        )}
      </CardContent>

      <CardFooter>
        {/* DRAFT: the OfferCard above owns the accept action. Only show a button
            here as a fallback when the offer failed to load. */}
        {isDraft &&
          offerFailed &&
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
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Landmark className="size-4" />
              Awaiting buyer payment at maturity
            </span>
            <div className="flex flex-col items-stretch gap-1 sm:items-end">
              <Button
                variant="outline"
                disabled={pending !== null}
                onClick={() => onSettle(invoice.id)}
              >
                {pending === "settle" ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <Wallet data-icon="inline-start" />
                )}
                {pending === "settle" ? "Settling…" : "Buyer pays invoice"}
                {pending !== "settle" && <RefreshCw data-icon="inline-end" className="size-3.5" />}
              </Button>
              <span className="text-[11px] text-muted-foreground sm:text-right">
                Demo: simulates the US buyer paying the virtual account.
              </span>
            </div>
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
