import { useCallback, useEffect, useState } from "react";
import { agentStatus, type AgentStatus } from "@/dashboard/data/api";
import { AgentPanel } from "@/components/AgentPanel";
import { AgentPerformance } from "./AgentPerformance";

/**
 * Operator-cockpit home for the autonomous underwriting agent.
 *
 * Thin loader around <AgentPanel>: it owns the agent status fetch (best-effort,
 * never blocks the cockpit) and hands the panel its refresh + acted callbacks.
 * The panel itself polls the decision feed while the agent is armed.
 */
export function Agent() {
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await agentStatus());
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const [perfKey, setPerfKey] = useState(0);

  return (
    <div className="flex flex-col gap-6">
      <AgentPanel
        status={status}
        loading={loading}
        onRefresh={load}
        onActed={() => {
          // The agent funds invoices on-chain; refreshing status pulls the new
          // decisions + stats, and re-mounts the performance view to reflect them.
          load();
          setPerfKey((k) => k + 1);
        }}
      />
      <AgentPerformance key={perfKey} />
    </div>
  );
}
