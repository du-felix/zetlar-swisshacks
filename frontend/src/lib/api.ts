// Typed client for the Django backend API.
// Base URL is configurable via VITE_API_BASE_URL (see frontend/.env.example).

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { detail?: string } | null;
    const detail =
      data && data.detail ? data.detail : `${res.status} ${res.statusText}`;
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export type InvoiceStatus = "draft" | "financed" | "settled" | "cancelled";
export type Currency = "USD" | "MXN";

export interface Invoice {
  id: number;
  reference: string;
  debtor_name: string;
  debtor_country: string;
  creditor_name: string;
  creditor_country: string;
  amount: string;
  currency: string;
  status: InvoiceStatus;
  due_date: string | null;
  creditor_address: string;
  advance_rate: string;
  payout_currency: Currency;
  financed_amount: string | null;
  payout_amount: string | null;
  fx_rate: string | null;
  loan_id: string;
  financing_tx_hash: string;
  fx_tx_hash: string;
  settlement_tx_hash: string;
  receivable_mpt_id: string;
  receivable_mint_tx_hash: string;
  financed_by: string;
  created_at: string;
}

export interface FxLeg {
  from_currency: string;
  to_currency: string;
  usd_in: string;
  mxn_out: string;
  effective_rate: string;
  amm_mid_price: string;
  bank_rate: string;
  bank_mxn_out: string;
  extra_mxn_vs_bank: string;
  tx_hash: string;
  explorer_url: string;
}

export interface FinanceResult {
  invoice: Invoice;
  principal_usd: string;
  payout_currency: Currency;
  payout_amount: string;
  fx: FxLeg | null;
  loan: {
    loan_id: string;
    tx_hash: string;
    explorer_url: string;
    broker_id: string;
    vault_id: string;
  };
  receivable: {
    mpt_issuance_id: string | null;
    tx_hash: string | null;
    explorer_url: string | null;
  };
  financed_by: string;
  exporter_address: string;
  exporter_balance_usd: string;
  exporter_balance_mxn: string;
  network: string;
  ledger_index: number | null;
  validated: boolean;
}

export interface SettleResult {
  invoice: Invoice;
  repayment_usd: string;
  repayment_tx_hash: string;
  explorer_url: string;
  pool_available_before: string | null;
  pool_available_after: string | null;
  pool_tvl_after: string | null;
  network: string;
  validated: boolean;
}

export interface PoolStatus {
  seeded: boolean;
  network: string;
  asset_currency: string;
  tvl: string;
  available: string;
  deployed: string;
  utilization_pct: string;
  cover_available: string | null;
  lenders: { name: string; address: string; deposited: string }[];
  invoices_financed: number;
  invoices_settled: number;
  total_financed: string;
  fx: {
    pair: string;
    mid_price: string;
    base_reserve: string;
    quote_reserve: string;
    trading_fee_pct: string;
  };
  ids: {
    vault_id: string;
    loan_broker_id: string;
    issuer: string;
    vault_account: string;
    mm_account: string;
  };
  explorer: { vault_account: string; mm_account: string };
}

export interface FxQuote {
  pair: string;
  mid_price: string;
  our_rate: string;
  our_fee_pct: string;
  bank_rate: string;
  bank_spread_pct: string;
  usd_in: string;
  our_mxn_out: string;
  bank_mxn_out: string;
  you_keep_extra_mxn: string;
}

export interface CredentialStatus {
  address: string;
  verified: boolean;
  type: string;
  issuer: string | null;
}

export interface NewInvoice {
  reference: string;
  debtor_name: string;
  creditor_name: string;
  amount: string;
  due_date?: string | null;
  payout_currency: Currency;
  advance_rate?: string;
  creditor_address?: string;
}

// --- Risk engine -------------------------------------------------------------
export type RiskDecision = "APPROVE" | "REVIEW" | "DECLINE";

export interface RiskFactor {
  key: string;
  label: string;
  weight: number;
  score: number; // 0–100 sub-score
  contribution: number;
  note: string;
}

export interface RiskGate {
  label: string;
  passed: boolean;
}

export interface RiskAssessment {
  invoice: number;
  invoice_reference: string;
  invoice_status: InvoiceStatus;
  score: string;
  band: string;
  decision: RiskDecision;
  recommended_advance_rate: string;
  default_probability: string;
  implied_apr: string | null;
  breakdown: RiskFactor[];
  gates: Record<string, RiskGate>;
  reasons: string[];
  data_sources: Record<string, string | SatResult>;
  inputs: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface SatResult {
  estado: string | null;
  es_cancelable: string | null;
  estatus_cancelacion: string | null;
  validacion_efos: string | null;
}

export interface AssessResult {
  assessment: RiskAssessment;
  advance_rate: string;
  invoice_status?: string;
  refreshed?: string;
  cfdi_source?: string;
  sat?: SatResult | null;
  sat_error?: string | null;
}

export interface CfdiIdentifiers {
  cfdi_uuid: string;
  issuer_rfc: string;
  receiver_rfc: string;
}

// --- Autonomous agent --------------------------------------------------------
export type AgentAction = "ACTED" | "SKIPPED" | "BLOCKED" | "ERROR";

export interface AgentPolicy {
  enabled: boolean;
  require_kyc: boolean;
  require_spread: boolean;
  min_score: string;
  max_advance_per_invoice: string;
  max_advance_per_cycle: string;
  pool_cost_apr: string;
  recovery_rate: string;
  updated_at: string;
}

export interface AgentDecision {
  id: number;
  invoice: number | null;
  invoice_reference: string;
  action: AgentAction;
  rule: string;
  rationale: string;
  inputs: Record<string, unknown>;
  amount: string | null;
  tx_hash: string;
  loan_id: string;
  mpt_issuance_id: string;
  explorer_url: string | null;
  trigger: string;
  created_at: string;
}

export interface AgentStats {
  decisions_total: number;
  funded_count: number;
  funded_total_usd: string;
  drafts_waiting: number;
  blocked_count: number;
}

export interface AgentStatus {
  policy: AgentPolicy;
  stats: AgentStats;
  network: string;
  latest_decisions: AgentDecision[];
}

export interface AgentTickResult {
  summary: {
    enabled: boolean;
    trigger?: string;
    considered: number;
    funded: number;
    detail?: string;
    available_after?: string;
    cycle_remaining_after?: string;
    decision_ids?: number[];
  };
  decisions: AgentDecision[];
  stats: AgentStats;
}

const emptyPost = { method: "POST", body: JSON.stringify({}) } satisfies RequestInit;

export const api = {
  listInvoices: () => request<Invoice[]>("/invoices/"),
  createInvoice: (body: NewInvoice) =>
    request<Invoice>("/invoices/", { method: "POST", body: JSON.stringify(body) }),
  financeInvoice: (id: number) =>
    request<FinanceResult>(`/invoices/${id}/finance/`, { method: "POST" }),
  settleInvoice: (id: number) =>
    request<SettleResult>(`/invoices/${id}/settle/`, { method: "POST" }),
  poolStatus: () => request<PoolStatus>("/xrpl/pool/"),
  credentialStatus: (address: string) =>
    request<CredentialStatus>(`/xrpl/credentials/${address}/`),
  fxQuote: (usd: number) => request<FxQuote>(`/xrpl/fx/?usd=${usd}`),
  addLiquidity: (body: { name: string; amount: string }) =>
    request<{ name: string; deposited: string; tx_hash: string; explorer_url: string; tvl: string }>(
      "/xrpl/pool/deposit/",
      { method: "POST", body: JSON.stringify(body) },
    ),
  // Risk engine — underwrites the invoice and syncs the risk-priced advance rate.
  getRisk: (invoiceId: number) =>
    request<RiskAssessment>(`/risk/invoices/${invoiceId}/`),
  assessRisk: (invoiceId: number) =>
    request<AssessResult>(`/risk/invoices/${invoiceId}/assess/`, emptyPost),
  importCfdi: (invoiceId: number, ids?: CfdiIdentifiers) =>
    request<AssessResult>(`/risk/invoices/${invoiceId}/import-cfdi/`, {
      method: "POST",
      body: JSON.stringify(ids ?? {}),
    }),
  refreshCredit: (invoiceId: number) =>
    request<AssessResult>(`/risk/invoices/${invoiceId}/refresh-credit/`, emptyPost),
  // Autonomous agent — executes underwriting-driven funding rules on-chain.
  agentStatus: () => request<AgentStatus>("/agent/status/"),
  agentDecisions: () => request<AgentDecision[]>("/agent/decisions/"),
  agentTick: () => request<AgentTickResult>("/agent/tick/", emptyPost),
  updateAgentPolicy: (body: Partial<AgentPolicy>) =>
    request<{ policy: AgentPolicy; changed: string[] }>("/agent/policy/", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
