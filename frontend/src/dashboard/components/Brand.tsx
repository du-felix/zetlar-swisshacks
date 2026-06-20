import { cn } from "@/lib/utils";

export function BoltMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid place-items-center rounded-full bg-z-mint text-z-base shadow-[0_0_18px_-2px_rgba(22,217,166,0.6)]",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-[58%]" fill="currentColor" aria-hidden>
        <path d="M13.5 2 4 13.2h6.2L9 22l9.6-11.7h-6.3L13.5 2Z" />
      </svg>
    </span>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <BoltMark className="size-7" />
      <span className="text-[19px] font-semibold lowercase tracking-tight text-white">
        zetlar
      </span>
    </div>
  );
}
