import { cn } from "@/lib/utils";

/**
 * The real zetlar mark — the bolt-Z glyph from the brand favicon, recolored to
 * the royal-blue accent so it blends into the JB palette. Single-color, flat.
 */
export function BoltMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 46"
      className={cn("inline-block shrink-0 text-z-blue", className)}
      fill="none"
      role="img"
      aria-label="zetlar"
    >
      <path
        fill="currentColor"
        d="M25.946 44.938c-.664.845-2.021.375-2.021-.698V33.937a2.26 2.26 0 0 0-2.262-2.262H10.287c-.92 0-1.456-1.04-.92-1.788l7.48-10.471c1.07-1.497 0-3.578-1.842-3.578H1.237c-.92 0-1.456-1.04-.92-1.788L10.013.474c.214-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.471c-1.07 1.498 0 3.579 1.842 3.579h11.377c.943 0 1.473 1.088.89 1.83L25.947 44.94z"
      />
    </svg>
  );
}

export function Wordmark({
  className,
  tone = "ink",
}: {
  className?: string;
  tone?: "ink" | "light";
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <BoltMark className="size-7" />
      <span
        className={cn(
          "font-serif text-[20px] font-medium tracking-tight",
          tone === "light" ? "text-white" : "text-z-ink",
        )}
      >
        zetlar
      </span>
    </div>
  );
}
