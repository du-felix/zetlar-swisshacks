export type RouteName = "overview" | "pipeline" | "risk" | "capital" | "invoice";

export interface Route {
  name: RouteName;
  invoiceId?: string;
}

export const ROUTE_META: Record<RouteName, { title: string; sub: string }> = {
  overview: { title: "Overview", sub: "Capital cockpit — deployment, recycling and the corridor pulse" },
  pipeline: { title: "Pipeline", sub: "Every deal from submitted to repaid" },
  risk: { title: "Risk & Portfolio", sub: "Concentration, expected loss and insurance coverage" },
  capital: { title: "Capital & Vault", sub: "The lending track — facility, vault headroom and net spread" },
  invoice: { title: "Invoice", sub: "Underwriting story" },
};
