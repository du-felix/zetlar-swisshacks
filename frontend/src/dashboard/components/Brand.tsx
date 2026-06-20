import { cn } from "@/lib/utils";

/**
 * The Zetlar mark — the brace-flanked "Z" set in an ink app-icon tile.
 * Self-contained (carries its own background) so it reads on light or dark.
 */
export function BoltMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 360"
      className={cn("block", className)}
      role="img"
      aria-label="Zetlar"
    >
      <rect x="6" y="6" width="348" height="348" rx="82" fill="#0C0E0B" stroke="#23271F" strokeWidth="2" />
      <g transform="translate(32,98) scale(0.82)" fill="none" stroke="#F3F0E8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M70 30 C52 30 54 48 54 64 C54 86 44 92 30 100 C44 108 54 114 54 136 C54 152 52 170 70 170" strokeWidth="12" />
        <path d="M290 30 C308 30 306 48 306 64 C306 86 316 92 330 100 C316 108 306 114 306 136 C306 152 308 170 290 170" strokeWidth="12" />
        <path d="M118 58 H238 L118 142 H238" strokeWidth="18" />
      </g>
      <path transform="translate(32,98) scale(0.82)" d="M112 100 H244" stroke="#0C0E0B" strokeWidth="13" fill="none" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <BoltMark className="size-7 rounded-[7px]" />
      <span className="flex items-baseline gap-1 text-[19px] font-semibold lowercase tracking-tight text-z-ink">
        <span className="font-bold text-z-mint">{"{"}</span>
        zetlar
        <span className="font-bold text-z-mint">{"}"}</span>
      </span>
    </div>
  );
}
