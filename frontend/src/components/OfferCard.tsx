import {
  ArrowRight,
  Clock,
  Gauge,
  Loader2,
  Receipt,
  ShieldAlert,
  Zap,
} from "lucide-react";

import { type Offer } from "@/lib/api";
import { fmtUSD } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const BAND_VARIANT: Record<string, "success" | "secondary" | "destructive"> = {
  A: "success",
  B: "success",
  C: "secondary",
  D: "destructive",
  E: "destructive",
};

/**
 * The risk-priced OFFER — the product's "aha" moment. One glance should tell the
 * exporter how much lands today, what it costs, and what's released at settlement.
 */
export function OfferCard({
  offer,
  pending,
  onAccept,
}: {
  offer: Offer;
  pending: boolean;
  onAccept: () => void;
}) {
  const advancePct = Math.round(Number(offer.advance_rate) * 100);
  const feePct = Number(offer.fee_pct);
  const apr = Number(offer.apr);
  const score = Number(offer.risk_score);
  const cur = offer.payout_currency;
  const declined = offer.decision === "DECLINE";
  const review = offer.decision === "REVIEW";

  return (
    <div className="rounded-xl border border-primary/30 bg-gradient-to-br from-primary/5 to-transparent p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Receipt className="size-4 text-primary" />
          Your financing offer
        </span>
        <Badge variant={BAND_VARIANT[offer.band] ?? "secondary"}>
          <Gauge data-icon="inline-start" />
          Grade {offer.band} · score {score.toFixed(0)}
        </Badge>
      </div>

      {/* Headline: cash today */}
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">You get today</span>
        <span className="text-4xl font-semibold tabular-nums text-success">
          {fmtUSD(offer.you_get_now)}
        </span>
        <span className="text-xs text-muted-foreground">
          {advancePct}% advance
          {cur === "MXN" && " · paid out in MXN on-chain via the AMM"}
        </span>
      </div>

      {/* Economics */}
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">Financing fee</dt>
          <dd className="text-sm font-medium tabular-nums">
            {fmtUSD(offer.fee_amount)}
            <span className="ml-1 font-normal text-muted-foreground">
              ({feePct.toFixed(1)}% · ~{apr.toFixed(1)}% APR)
            </span>
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3" />
            Released when the buyer pays
          </dt>
          <dd className="text-sm font-medium tabular-nums">
            {fmtUSD(offer.you_get_at_settlement)}
          </dd>
        </div>
      </dl>

      {/* Action */}
      <div className="mt-5">
        {declined ? (
          <div className="flex items-center gap-2 rounded-lg border border-dashed bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            <ShieldAlert className="size-4 shrink-0" />
            Not eligible for financing
          </div>
        ) : (
          <Button size="lg" className="w-full" disabled={pending} onClick={onAccept}>
            {pending ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : review ? (
              <ShieldAlert data-icon="inline-start" />
            ) : (
              <Zap data-icon="inline-start" />
            )}
            {pending
              ? "Advancing on XRPL…"
              : review
                ? "Approve & get paid"
                : "Accept & get paid"}
            {!pending && <ArrowRight data-icon="inline-end" />}
          </Button>
        )}
      </div>
    </div>
  );
}
