export type RouteName = "overview" | "pipeline" | "risk" | "capital" | "flywheel" | "tenants" | "integrations" | "agent" | "invoice";

export interface Route {
  name: RouteName;
  invoiceId?: string;
}

export const ROUTE_META: Record<RouteName, { title: string; sub: string }> = {
  overview: { title: "Overview", sub: "Capital cockpit — deployment, recycling and the corridor pulse" },
  pipeline: { title: "Pipeline", sub: "Every deal from submitted to repaid" },
  risk: { title: "Risk & Portfolio", sub: "Concentration, expected loss and insurance coverage" },
  capital: { title: "Capital & Vault", sub: "The lending track — facility, vault headroom and net spread" },
  flywheel: { title: "Capital Flywheel", sub: "How capital cycles — vault, lending protocol and FX, end to end" },
  tenants: { title: "Tenants", sub: "All exporter accounts — exposure, status and impersonation" },
  integrations: { title: "Integrations", sub: "The connected ecosystem — rails, verification, accounting, insurance" },
  agent: { title: "Agent", sub: "Autonomous underwriter — auto-funds eligible paper within your guardrails" },
  invoice: { title: "Invoice", sub: "Underwriting story" },
};
