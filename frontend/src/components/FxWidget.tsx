import { useEffect, useState } from "react";
import { ArrowRight, Landmark, Sparkles } from "lucide-react";

import { api, type FxQuote } from "@/lib/api";
import { fmtMXN, fmtNum } from "@/lib/format";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function FxWidget() {
  const [usd, setUsd] = useState("48000");
  const [quote, setQuote] = useState<FxQuote | null>(null);

  useEffect(() => {
    let active = true;
    const n = Number(usd) || 0;
    api
      .fxQuote(n)
      .then((d) => active && setQuote(d))
      .catch(() => active && setQuote(null));
    return () => {
      active = false;
    };
  }, [usd]);

  const ourOut = quote ? Number(quote.our_mxn_out) : 0;
  const bankOut = quote ? Number(quote.bank_mxn_out) : 0;
  const extra = quote ? Number(quote.you_keep_extra_mxn) : 0;
  const bankPctOfOurs = ourOut ? Math.max(8, (bankOut / ourOut) * 100) : 100;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            On-chain FX · USD → MXN
          </CardTitle>
          {quote && (
            <Badge variant="secondary" className="font-mono">
              1 USD = {fmtNum(quote.mid_price, 2)} MXN
            </Badge>
          )}
        </div>
        <CardDescription>
          Live rate from the XRPL AMM. The exporter chooses MXN and the swap is atomic.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Convert</span>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              $
            </span>
            <Input
              type="number"
              min="0"
              step="1000"
              value={usd}
              onChange={(e) => setUsd(e.target.value)}
              className="h-9 w-36 pl-6 font-medium tabular-nums"
            />
          </div>
          <span className="text-sm text-muted-foreground">USD</span>
        </div>

        <div className="flex flex-col gap-3">
          {/* Float / XRPL */}
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <span className="inline-block size-2 rounded-full bg-primary" />
                Float · XRPL AMM
              </span>
              <span className="text-sm font-semibold tabular-nums">
                {fmtMXN(ourOut, 0)}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: "100%" }} />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {quote?.our_fee_pct ?? "0.5"}% pool fee · rate {fmtNum(quote?.our_rate ?? 0, 2)}
            </p>
          </div>

          {/* Bank */}
          <div className="rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                <Landmark className="size-3.5" />
                Traditional bank
              </span>
              <span className="text-sm font-semibold tabular-nums text-muted-foreground">
                {fmtMXN(bankOut, 0)}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-muted-foreground/40"
                style={{ width: `${bankPctOfOurs}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              ~{quote?.bank_spread_pct ?? "3"}% FX spread · rate {fmtNum(quote?.bank_rate ?? 0, 2)}
            </p>
          </div>
        </div>

        <div
          className={cn(
            "flex items-center justify-center gap-2 rounded-lg bg-success/10 px-3 py-2.5 text-sm font-medium text-success",
            !extra && "opacity-0",
          )}
        >
          <ArrowRight className="size-4" />
          Exporter keeps {fmtMXN(extra, 0)} more on this conversion
        </div>
      </CardContent>
    </Card>
  );
}
