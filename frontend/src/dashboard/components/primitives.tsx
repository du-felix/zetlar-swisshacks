import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRails } from "../lib/rails";
import { num, usd, shortHash } from "../lib/format";
import { txUrl, acctUrl, shortAddr } from "../lib/chain";
import { useCountUp } from "../lib/hooks";

export function Panel({
  children,
  className,
  glow,
  pad = true,
}: {
  children: ReactNode;
  className?: string;
  glow?: boolean;
  pad?: boolean;
}) {
  return (
    <div
      className={cn(
        "z-card rounded-2xl",
        pad && "p-5",
        glow && "z-glow-mint",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "font-mono text-[10.5px] uppercase tracking-[0.22em] text-z-muted",
        className,
      )}
    >
      {children}
    </div>
  );
}

type Tone = "mint" | "blue" | "coral" | "amber" | "muted";
const toneClasses: Record<Tone, string> = {
  mint: "text-z-mint bg-z-mint/10 ring-z-mint/30",
  blue: "text-z-blue bg-z-blue/10 ring-z-blue/30",
  coral: "text-z-coral bg-z-coral/10 ring-z-coral/30",
  amber: "text-z-amber bg-z-amber/10 ring-z-amber/30",
  muted: "text-z-muted bg-black/[0.035] ring-black/10",
};

export function Pill({
  children,
  tone = "muted",
  dot,
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset",
        toneClasses[tone],
        className,
      )}
    >
      {dot && <span className={cn("size-1.5 rounded-full bg-current", "z-live-dot")} />}
      {children}
    </span>
  );
}

/** Rails-aware money. Human → fiat $; machine → on-chain token amount, dissolving in. */
export function Money({
  amount,
  asset = "RLUSD",
  className,
  compact,
  forceFiat,
}: {
  amount: number;
  asset?: "RLUSD" | "MXNB";
  className?: string;
  compact?: boolean;
  forceFiat?: boolean;
}) {
  const { rails } = useRails();
  const machine = rails && !forceFiat;
  const shown = asset === "MXNB" ? amount * 17.05 : amount;
  return (
    <span
      key={machine ? "m" : "h"}
      className={cn("tnum z-dissolve", machine && "text-z-blue", className)}
    >
      {machine ? (
        <>
          {num(Math.round(shown))} <span className="text-z-muted">{asset}</span>
        </>
      ) : (
        usd(amount, { compact })
      )}
    </span>
  );
}

/**
 * Big animated metric readout. When `chain` is supplied it becomes rails-aware:
 * with the toggle on, the same figure resolves into its on-chain token form
 * (RLUSD/MXNB) and dissolves in — same number, machine language.
 */
export function Metric({
  value,
  format = "usd",
  chain,
  className,
}: {
  value: number;
  format?: "usd" | "num" | "usd-compact" | "x" | "pct";
  /** Token the USD value maps to on-chain; enables the rails flip. */
  chain?: "RLUSD" | "MXNB";
  className?: string;
}) {
  const { rails } = useRails();
  const machine = rails && !!chain;
  const target = machine && chain === "MXNB" ? value * 17.05 : value;
  const v = useCountUp(target);
  let text: string;
  if (machine) {
    text = num(Math.round(v));
  } else {
    switch (format) {
      case "usd": text = usd(v); break;
      case "usd-compact": text = usd(v, { compact: true }); break;
      case "x": text = `${v.toFixed(1)}×`; break;
      case "pct": text = `${v.toFixed(1)}%`; break;
      default: text = num(Math.round(v));
    }
  }
  return (
    <span key={machine ? "m" : "h"} className={cn("tnum font-mono z-dissolve", machine && "text-z-blue", className)}>
      {text}
      {machine && <span className="ml-1.5 text-[0.5em] font-medium text-z-muted">{chain}</span>}
    </span>
  );
}

/**
 * The core of the rails toggle: one fact, two languages. Renders `human` when the
 * toggle is off and `chain` when it's on, dissolving between them in place.
 */
export function Dual({ human, chain, className }: { human: ReactNode; chain: ReactNode; className?: string }) {
  const { rails } = useRails();
  return (
    <span key={rails ? "m" : "h"} className={cn("z-dissolve", className)}>
      {rails ? chain : human}
    </span>
  );
}

/** Rails-only content — collapses to nothing when the toggle is off. */
export function ChainOnly({ children, className }: { children: ReactNode; className?: string }) {
  const { rails } = useRails();
  if (!rails) return null;
  return <span className={cn("z-dissolve", className)}>{children}</span>;
}

/** A mono explorer link to a transaction on XRPL Devnet. */
export function HashLink({ hash, className }: { hash: string; className?: string }) {
  return (
    <a
      href={txUrl(hash)}
      target="_blank"
      rel="noreferrer"
      className={cn("inline-flex items-center gap-1 font-mono text-[11px] text-z-blue hover:underline", className)}
    >
      {shortHash(hash)} <ExternalLink className="size-2.5" />
    </a>
  );
}

/** A mono explorer link to an account on XRPL Devnet. */
export function AddrLink({ addr, label, className }: { addr: string; label?: string; className?: string }) {
  return (
    <a
      href={acctUrl(addr)}
      target="_blank"
      rel="noreferrer"
      className={cn("inline-flex items-center gap-1 font-mono text-[11px] text-z-blue hover:underline", className)}
    >
      {label ? `${label} ` : ""}{shortAddr(addr)} <ExternalLink className="size-2.5" />
    </a>
  );
}

export function ProgressBar({
  value,
  tone = "mint",
  className,
}: {
  value: number; // 0..1
  tone?: Tone;
  className?: string;
}) {
  const fill: Record<Tone, string> = {
    mint: "bg-z-mint",
    blue: "bg-z-blue",
    coral: "bg-z-coral",
    amber: "bg-z-amber",
    muted: "bg-z-muted",
  };
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-black/[0.045]", className)}>
      <div
        className={cn("h-full rounded-full transition-[width] duration-700", fill[tone])}
        style={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }}
      />
    </div>
  );
}
