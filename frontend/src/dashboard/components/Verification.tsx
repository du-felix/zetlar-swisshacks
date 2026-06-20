import { Check, Clock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VerificationSignal } from "../data/types";
import { dateShort } from "../lib/format";

const statusStyle = {
  pass: { ring: "ring-z-mint/40", bg: "bg-z-mint/12", text: "text-z-mint", icon: Check },
  pending: { ring: "ring-z-amber/35", bg: "bg-z-amber/10", text: "text-z-amber", icon: Clock },
  fail: { ring: "ring-z-coral/45", bg: "bg-z-coral/12", text: "text-z-coral", icon: X },
} as const;

/** Compact badge cluster for pipeline cards. */
export function SignalCluster({ signals }: { signals: VerificationSignal[] }) {
  return (
    <div className="flex items-center gap-1">
      {signals.map((s) => {
        const st = statusStyle[s.status];
        const Icon = st.icon;
        return (
          <span
            key={s.key}
            title={`${s.label}: ${s.result}`}
            className={cn(
              "grid size-5 place-items-center rounded-md ring-1 ring-inset",
              st.bg,
              st.ring,
              st.text,
            )}
          >
            <Icon className="size-3" strokeWidth={3} />
          </span>
        );
      })}
    </div>
  );
}

/** Trust meter — fills as SAT, EFOS, RUG, buyer-confirmation clear. */
export function TrustMeter({ signals }: { signals: VerificationSignal[] }) {
  const passed = signals.filter((s) => s.status === "pass").length;
  const failed = signals.some((s) => s.status === "fail");
  const label = failed ? "Verification failed" : passed === signals.length ? "Fully verified" : "Verifying";
  const tone = failed ? "coral" : passed === signals.length ? "mint" : "amber";
  const toneText = { coral: "text-z-coral", mint: "text-z-mint", amber: "text-z-amber" }[tone];
  const toneBg = { coral: "bg-z-coral", mint: "bg-z-mint", amber: "bg-z-amber" }[tone];

  return (
    <div>
      <div className="flex items-end justify-between">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-z-muted">Trust meter</div>
          <div className={cn("mt-1 text-2xl font-semibold", toneText)}>{label}</div>
        </div>
        <div className="tnum font-mono text-3xl font-semibold text-z-ink">
          {passed}
          <span className="text-z-muted">/{signals.length}</span>
        </div>
      </div>

      {/* segmented fuel gauge */}
      <div className="mt-4 grid grid-cols-4 gap-1.5">
        {signals.map((s, i) => (
          <div
            key={s.key}
            className={cn(
              "h-1.5 rounded-full transition-all duration-500",
              s.status === "pass" ? toneBg : s.status === "fail" ? "bg-z-coral" : "bg-black/[0.06]",
            )}
            style={{ transitionDelay: `${i * 90}ms` }}
          />
        ))}
      </div>

      <div className="mt-5 space-y-2.5">
        {signals.map((s) => {
          const st = statusStyle[s.status];
          const Icon = st.icon;
          return (
            <div key={s.key} className="flex items-center gap-3">
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-lg ring-1 ring-inset",
                  st.bg, st.ring, st.text, s.status === "pass" && "z-pop",
                )}
              >
                <Icon className="size-3.5" strokeWidth={3} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-z-ink">{s.label}</span>
                  <span className={cn("font-mono text-xs", st.text)}>{s.result}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-z-muted">{s.source}</span>
                  <span className="font-mono text-[10px] text-z-muted">
                    {s.at ? dateShort(s.at) : s.status === "pending" ? "in progress" : "—"}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
