import { useEffect, useState } from "react";
import { Check, Loader2, ShieldCheck } from "lucide-react";

import { cn } from "@/lib/utils";

// The compliance checks we "run" during KYB/KYC. The last one is the on-chain
// leg (issuing the XLS-70 credential) and is styled to stand out.
const CHECKS = [
  { label: "Business verified against SAT", onChain: false },
  { label: "Beneficial owners identified", onChain: false },
  { label: "Sanctions screening clear", onChain: false },
  { label: "Issuing on-chain KYC credential…", onChain: true },
] as const;

const STEP_MS = 850;

/**
 * Animated checklist that ticks through the verification steps while the real
 * `api.runKyc` call is in flight.
 *
 * - `running`  → step through the checks on a timer.
 * - `done`     → snap everything to checked (the real call resolved).
 * - otherwise  → show the idle, unchecked list.
 *
 * The animation is purely cosmetic; completion is driven by the parent's
 * await on the API, not by this timer.
 */
export function KycChecklist({
  running,
  done,
}: {
  running: boolean;
  done: boolean;
}) {
  // How many checks are visually completed (0..CHECKS.length).
  const [completed, setCompleted] = useState(0);

  useEffect(() => {
    if (done) {
      setCompleted(CHECKS.length);
      return;
    }
    if (!running) {
      setCompleted(0);
      return;
    }
    // Tick through the checks, but hold the last (on-chain) one "in progress"
    // until the real call resolves and flips `done`.
    setCompleted(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i < CHECKS.length; i++) {
      timers.push(setTimeout(() => setCompleted(i), STEP_MS * i));
    }
    return () => timers.forEach(clearTimeout);
  }, [running, done]);

  return (
    <ul className="flex flex-col gap-2.5">
      {CHECKS.map((check, i) => {
        const isDone = i < completed || done;
        const isActive = !done && running && i === completed;
        const isPending = !isDone && !isActive;
        return (
          <li
            key={check.label}
            className={cn(
              "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors",
              isDone && "border-success/30 bg-success/5",
              isActive && "border-primary/30 bg-primary/5",
              isPending && "border-border bg-muted/30",
            )}
          >
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full",
                isDone && "bg-success/15 text-success",
                isActive && "text-primary",
                isPending && "text-muted-foreground/40",
              )}
            >
              {isDone ? (
                <Check className="size-3.5" />
              ) : isActive ? (
                <Loader2 className="size-4 animate-spin" />
              ) : check.onChain ? (
                <ShieldCheck className="size-3.5" />
              ) : (
                <span className="size-1.5 rounded-full bg-current" />
              )}
            </span>
            <span
              className={cn(
                "flex-1",
                isDone && "text-foreground",
                isActive && "font-medium text-foreground",
                isPending && "text-muted-foreground",
                check.onChain && (isDone || isActive) && "font-medium",
              )}
            >
              {check.label}
            </span>
            {check.onChain && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                XLS-70
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
