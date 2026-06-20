// Typed domain model for the zetlar operator dashboard.
// This is the clean interface the UI reads from; the mock layer (mock.ts) implements
// it today and can be swapped for the real API (apps/risk + apps/verification) later.

export type Stage =
  | "submitted"
  | "verifying"
  | "buyer_confirmed"
  | "approved"
  | "advanced"
  | "maturing"
  | "repaid"
  | "disputed";

export const STAGE_ORDER: Stage[] = [
  "submitted",
  "verifying",
  "buyer_confirmed",
  "approved",
  "advanced",
  "maturing",
  "repaid",
];

export const STAGE_LABEL: Record<Stage, string> = {
  submitted: "Submitted",
  verifying: "Verifying",
  buyer_confirmed: "Buyer-confirmed",
  approved: "Approved",
  advanced: "Advanced",
  maturing: "Maturing",
  repaid: "Repaid",
  disputed: "Disputed",
};

export type SignalKey = "cfdi" | "efos" | "rug" | "buyer";
export type SignalStatus = "pass" | "fail" | "pending";

export interface VerificationSignal {
  key: SignalKey;
  label: string;
  status: SignalStatus;
  /** Short machine-readable result, e.g. "Vigente", "Not listed", "Unpledged". */
  result: string;
  /** Where this comes from in production (mocked here). */
  source: string;
  at: string | null; // ISO timestamp when it cleared
}

export interface OnChainStep {
  key: "token" | "advance" | "escrow" | "repay";
  label: string;
  /** Human framing, e.g. "Advance released to Aceros de Monterrey". */
  human: string;
  /** Machine framing, e.g. "VaultClawback · 188,180 RLUSD". */
  machine: string;
  asset: "RLUSD" | "MXNB" | "INVOICE-NFT";
  amount: number | null;
  txHash: string | null;
  at: string | null;
  done: boolean;
}

export interface RiskBreakdown {
  /** Buyer credit layer — the primary credit (carries the deal). 0–100. */
  buyer: number;
  /** Invoice / fraud layer (CFDI behaviour). 0–100. */
  invoice: number;
  /** Exporter layer — deliberately down-weighted, floored. 0–100. */
  exporter: number;
}

export interface Invoice {
  id: string;
  tenantId: string; // multi-tenant isolation key — every record carries it
  ref: string; // CFDI-style folio
  exporter: string;
  exporterCity: string;
  exporterTenureMonths: number;
  buyer: string;
  buyerRating: string; // S&P-style
  buyerCreditScore: number; // 0–100
  buyerConfirmed: boolean;
  sector: "Auto parts" | "Electronics" | "Industrial" | "Appliances";
  amount: number; // USD face value
  termDays: number;
  discountPct: number; // 3 = 3%
  advanceRate: number; // 0.97 etc.
  stage: Stage;
  issuedAt: string;
  dueDate: string;
  riskScore: number; // 0–100 combined
  decision: "APPROVE" | "REVIEW" | "DECLINE";
  limit: number;
  pricedSpread: number; // annualised net %
  expectedLoss: number; // USD
  insured: boolean;
  insurer: string | null;
  breakdown: RiskBreakdown;
  verification: VerificationSignal[];
  onchain: OnChainStep[];
}

export interface Concentration {
  name: string;
  pct: number; // 0–1 share of book
  amount: number;
  cap: number; // policy cap, 0–1
}

export interface PortfolioData {
  byBuyer: Concentration[];
  byExporter: Concentration[];
  bySector: Concentration[];
  insuredPct: number; // 0–1
  reserveCoverage: number; // x (e.g. 2.4 = 2.4x expected loss)
  expectedLossCurve: { day: number; cumulative: number }[];
}

export interface CapitalData {
  facility: number;
  vaultDeployed: number;
  vaultHeadroom: number;
  costOfCapital: number; // annualised %
  grossYield: number; // %
  netSpread: number; // %
  lenders: { name: string; committed: number; deployed: number; apy: number }[];
  utilization: { label: string; value: number }[]; // sparkline of utilization over time
}

export interface SettlementEvent {
  id: string;
  asset: "RLUSD" | "MXNB";
  amount: number;
  from: string;
  to: string;
  kind: "advance" | "repayment" | "fx";
  secondsAgo: number;
  txHash: string;
  /** Ledger index the tx validated in — shown in the machine view. */
  ledgerIndex: number;
  /** XRPL accounts behind the human from/to labels (machine view). */
  fromAddr?: string;
  toAddr?: string;
}

export interface Tenant {
  id: string;
  name: string;
  city: string;
  rfc: string;
  sector: Invoice["sector"];
  tenureMonths: number;
  // Bank-style balances (USD).
  availableBalance: number;
  inTransit: number;
  // Virtual IBANs provided by AMINA (the fiat layer).
  ibans: { label: string; iban: string; currency: "USD" | "MXN" }[];
  connectedApps: string[]; // integration ids
  status: "active" | "onboarding" | "review";
  exposure: number; // total outstanding the platform holds for this tenant
}

export type ConnStatus = "connected" | "sandbox" | "available";

export interface Integration {
  id: string;
  name: string;
  category: "Rails & banking" | "Verification" | "Accounting & e-invoicing" | "Insurance";
  blurb: string;
  status: ConnStatus;
  lastSync: string | null; // ISO
  tenantConnectable: boolean; // appears in the tenant "connect your tools" flow
}

export interface BankTxn {
  id: string;
  tenantId: string;
  date: string;
  description: string;
  counterparty: string;
  kind: "advance" | "buyer_payment" | "payout" | "fee";
  amount: number; // signed USD (+ in, - out)
  currency: "USD" | "MXN";
  status: "completed" | "pending";
}

export interface Overview {
  capitalDeployed: number;
  facility: number;
  vaultHeadroom: number;
  weightedYield: number;
  expectedLoss: number;
  liveAdvances: number;
  outstanding: number;
  repaidThisMonth: number;
  recyclingPerYear: number; // ~6x
  avgTimeToCashMins: number;
  deployedSeries: { label: string; value: number }[];
}
