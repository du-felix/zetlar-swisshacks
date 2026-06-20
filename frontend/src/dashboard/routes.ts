export type RouteName = "overview" | "pipeline" | "risk" | "capital" | "tenants" | "confirmations" | "integrations" | "agent" | "invoice";

export interface Route {
  name: RouteName;
  invoiceId?: string;
}

export const ROUTE_META: Record<RouteName, { title: string; sub: string }> = {
  overview: { title: "Overview", sub: "Capital cockpit — deployment, recycling and the corridor pulse" },
  pipeline: { title: "Pipeline", sub: "Every deal from submitted to repaid" },
  risk: { title: "Risk & Portfolio", sub: "Concentration, expected loss and insurance coverage" },
  capital: { title: "Capital & Vault", sub: "The lending track — facility, vault headroom and net spread" },
  tenants: { title: "Tenants", sub: "All exporter accounts — exposure, status and impersonation" },
  confirmations: { title: "Confirmations", sub: "Outbox — signing requests sent to buyers and their banks" },
  integrations: { title: "Integrations", sub: "The connected ecosystem — rails, verification, accounting, insurance" },
  agent: { title: "Agent", sub: "Autonomous underwriter — auto-funds eligible paper within your guardrails" },
  invoice: { title: "Invoice", sub: "Underwriting story" },
};
