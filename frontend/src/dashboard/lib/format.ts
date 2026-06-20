// Formatting helpers — money figures are tabular, terse, terminal-grade.

export function usd(n: number, opts: { compact?: boolean; cents?: boolean } = {}): string {
  if (opts.compact && Math.abs(n) >= 1000) {
    return (
      "$" +
      new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n)
    );
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: opts.cents ? 2 : 0,
  }).format(n);
}

export function num(n: number, max = 0): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: max }).format(n);
}

export function pct(n: number, digits = 1): string {
  return `${n.toFixed(digits)}%`;
}

export function shortHash(h: string | null, head = 6, tail = 4): string {
  if (!h) return "—";
  return `${h.slice(0, head)}…${h.slice(-tail)}`;
}

export function timeAgo(seconds: number): string {
  if (seconds < 60) return `${seconds}s ago`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

export function dateShort(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const EXPLORER = "https://devnet.xrpl.org/transactions/";
