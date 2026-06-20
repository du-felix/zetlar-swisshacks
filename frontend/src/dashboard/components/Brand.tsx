import { cn } from "@/lib/utils";

const ARCHIVO = "'Archivo Variable', system-ui, sans-serif";

/**
 * Zetlar app icon (favicon F6) — a rounded tile with the { } braces + Z mark.
 *   variant="navy" → navy tile, blue braces, white Z (for light surfaces).
 *   variant="blue" → blue tile, white braces + Z (pops on navy rails).
 * Self-contained; use in collapsed rails, avatars, favicons.
 */
export function BoltMark({
  className,
  variant = "navy",
}: {
  className?: string;
  variant?: "navy" | "blue";
}) {
  const tile = variant === "blue" ? "#4A63F0" : "#161E45";
  const brace = variant === "blue" ? "#FFFFFF" : "#5468F2";
  return (
    <svg viewBox="0 0 360 360" className={cn("block", className)} role="img" aria-label="Zetlar">
      <rect x="6" y="6" width="348" height="348" rx="100" fill={tile} />
      <g transform="translate(28,86) scale(0.86)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M70 22 C52 22 54 42 54 60 C54 84 44 92 30 102 C44 112 54 120 54 144 C54 162 52 182 70 182" stroke={brace} strokeWidth="13" />
        <path d="M290 22 C308 22 306 42 306 60 C306 84 316 92 330 102 C316 112 306 120 306 144 C306 162 308 182 290 182" stroke={brace} strokeWidth="13" />
        <path d="M118 46 H238 L118 158 H238" stroke="#FFFFFF" strokeWidth="24" />
      </g>
    </svg>
  );
}

/**
 * The { zetlar } lockup — blue brace glyphs flanking the Archivo wordmark.
 * Size is driven by the host font-size (text-[Npx]); braces scale in em.
 *   tone="ink"   → navy text, indigo braces (light surfaces).
 *   tone="light" → white text, brighter braces (navy surfaces).
 */
export function Wordmark({
  className,
  tone = "ink",
}: {
  className?: string;
  tone?: "ink" | "light";
}) {
  const brace = tone === "light" ? "#5468F2" : "#3A53E0";
  const text = tone === "light" ? "#FFFFFF" : "#161E45";
  return (
    <span
      className={cn("inline-flex items-center gap-[0.14em] text-[22px] leading-none", className)}
      role="img"
      aria-label="zetlar"
    >
      <svg viewBox="0 0 80 200" fill="none" className="h-[0.92em] w-auto shrink-0" aria-hidden>
        <path d="M62 20 C42 20 44 40 44 58 C44 82 30 92 16 102 C30 112 44 122 44 146 C44 164 42 184 62 184" stroke={brace} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span
        className="lowercase"
        style={{ fontFamily: ARCHIVO, fontWeight: 800, letterSpacing: "-0.04em", color: text }}
      >
        zetlar
      </span>
      <svg viewBox="0 0 80 200" fill="none" className="h-[0.92em] w-auto shrink-0" aria-hidden>
        <path d="M18 20 C38 20 36 40 36 58 C36 82 50 92 64 102 C50 112 36 122 36 146 C36 164 38 184 18 184" stroke={brace} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
