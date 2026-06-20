import { cn } from "@/lib/utils";

/**
 * Monogram — a deep JB-blue seal with a white serif "Z" and a hairline
 * royal-blue keyline. Restrained, modern private-bank. No gradients.
 */
export function BoltMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-[22%] bg-z-navy ring-1 ring-inset ring-[#2f6bff]/45",
        className,
      )}
      aria-hidden
    >
      <span
        className="font-serif font-medium leading-none text-white"
        style={{ fontSize: "62%" }}
      >
        Z
      </span>
    </span>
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
