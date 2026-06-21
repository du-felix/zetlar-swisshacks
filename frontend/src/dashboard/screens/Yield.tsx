import { ZetlarYieldPanel } from "@/components/ZetlarYieldPanel";

/**
 * Operator-cockpit home for Zetlar Yield — the tranched receivables fund.
 *
 * Thin wrapper around <ZetlarYieldPanel>: the panel owns its own fund-stack
 * fetch, deposit forms and engine runner, refreshing from the stack the POST
 * endpoints return. Mirrors the Agent screen's loader-around-panel pattern.
 */
export function Yield() {
  return <ZetlarYieldPanel />;
}
