import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRails } from "../lib/rails";

function RailsToggle() {
  const { rails, toggle } = useRails();
  return (
    <button
      onClick={toggle}
      role="switch"
      aria-checked={rails}
      aria-label="Show the rails"
      className={cn(
        "group flex items-center gap-2.5 rounded-full border py-1.5 pl-2.5 pr-3 transition-colors",
        rails
          ? "border-z-blue/50 bg-z-blue/10 text-z-blue z-glow-mint"
          : "border-z-line/70 bg-z-panel/60 text-z-muted hover:text-z-ink",
      )}
    >
      <span
        className={cn(
          "relative h-4 w-7 rounded-full transition-colors",
          rails ? "bg-z-blue/40" : "bg-white/10",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-3 rounded-full bg-white transition-all duration-300",
            rails ? "left-3.5 bg-z-blue shadow-[0_0_8px_rgba(61,168,255,0.9)]" : "left-0.5",
          )}
        />
      </span>
      <span className="text-[12px] font-medium">
        {rails ? "On-chain rails" : "Show the rails"}
      </span>
    </button>
  );
}

export function Topbar({ title, sub }: { title: string; sub?: string }) {
  return (
    <header className="sticky top-0 z-20 flex items-center gap-4 border-b border-z-line/60 bg-z-base/80 px-5 py-3.5 backdrop-blur-xl sm:px-7">
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[17px] font-semibold tracking-tight text-white">{title}</h1>
        {sub && <p className="truncate text-[12.5px] text-z-muted">{sub}</p>}
      </div>

      <div className="hidden items-center gap-2 rounded-lg border border-z-line/60 bg-z-panel/50 px-3 py-2 text-z-muted md:flex">
        <Search className="size-3.5" />
        <span className="text-[12px]">Search deals, buyers…</span>
        <kbd className="ml-2 rounded bg-white/6 px-1.5 py-0.5 font-mono text-[10px] text-z-muted">⌘K</kbd>
      </div>

      <div className="flex items-center gap-2">
        <span className="hidden items-center gap-1.5 rounded-full border border-z-line/60 bg-z-panel/50 px-2.5 py-1.5 text-[11px] text-z-muted sm:flex">
          <span className="size-1.5 rounded-full bg-z-mint z-live-dot" />
          XRPL Devnet
        </span>
        <RailsToggle />
      </div>
    </header>
  );
}
