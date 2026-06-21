import type { ApiInvoice } from "./data/api";

export type RouteName = "overview" | "pipeline" | "risk" | "capital" | "flywheel" | "yield" | "tenants" | "confirmations" | "integrations" | "agent" | "invoice" | "tenant" | "buyer";

export interface Route {
  name: RouteName;
  /** The deal being inspected on the invoice detail page. */
  invoice?: ApiInvoice;
  /** Exporter (creditor) name — for the tenant 360 page. */
  tenantName?: string;
  /** US buyer (debtor) name — for the buyer 360 page. */
  buyerName?: string;
}

export const ROUTE_META: Record<RouteName, { title: string; sub: string }> = {
  overview: { title: "Overview", sub: "Capital cockpit — deployment, recycling and the corridor pulse" },
  pipeline: { title: "Pipeline", sub: "Every deal from submitted to repaid" },
  risk: { title: "Risk & Portfolio", sub: "Concentration, expected loss and insurance coverage" },
  capital: { title: "Capital & Vault", sub: "The lending track — facility, vault headroom and net spread" },
  flywheel: { title: "Capital Flywheel", sub: "How capital cycles — vault, lending protocol and FX, end to end" },
  yield: { title: "Zetlar Yield", sub: "The structured product — senior/junior tranches, leverage and the engine" },
  tenants: { title: "Tenants", sub: "All exporter accounts — exposure, status and impersonation" },
  confirmations: { title: "Confirmations", sub: "Outbox — signing requests sent to buyers and their banks" },
  integrations: { title: "Integrations", sub: "The connected ecosystem — rails, verification, accounting, insurance" },
  agent: { title: "Agent", sub: "Autonomous underwriter — auto-funds eligible paper within your guardrails" },
  invoice: { title: "Invoice", sub: "Underwriting story" },
  tenant: { title: "Exporter 360", sub: "One exporter — financing history, advance cadence and risk profile" },
  buyer: { title: "Buyer 360", sub: "One US obligor — receivables collected, amount owed and credit standing" },
};
