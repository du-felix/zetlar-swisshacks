import { useCallback, useEffect, useState } from "react";
import { agentStatus, type AgentStatus } from "@/dashboard/data/api";
import { AgentPanel } from "@/components/AgentPanel";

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

  return (
    <AgentPanel
      status={status}
      loading={loading}
      onRefresh={load}
      onActed={() => {
        // The agent funds invoices on-chain; refreshing status pulls the new
        // decisions + stats. Pipeline/Overview re-fetch on next visit.
        load();
      }}
    />
  );
}
