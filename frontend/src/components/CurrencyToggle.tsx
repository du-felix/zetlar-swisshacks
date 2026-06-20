import { cn } from "@/lib/utils";
import type { Currency } from "@/lib/api";

const OPTIONS: { code: Currency; label: string; flag: string }[] = [
  { code: "USD", label: "US Dollar · RLUSD", flag: "🇺🇸" },
  { code: "MXN", label: "Mexican Peso", flag: "🇲🇽" },
];

export function CurrencyToggle({
  value,
  onChange,
  disabled,
}: {
  value: Currency;
  onChange: (c: Currency) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {OPTIONS.map((o) => (
        <button
          key={o.code}
          type="button"
          disabled={disabled}
          aria-pressed={value === o.code}
          onClick={() => onChange(o.code)}
          className={cn(
            "flex flex-col items-start gap-0.5 rounded-lg border p-3 text-left transition-colors",
            value === o.code
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "border-input hover:bg-muted/50",
            disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <span className="text-sm font-semibold">
            {o.flag} {o.code}
          </span>
          <span className="text-xs text-muted-foreground">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
