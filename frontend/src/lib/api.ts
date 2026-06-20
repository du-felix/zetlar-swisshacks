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
  exporter: number | null;
  collection_account: string;
  holdback_amount: string | null;
  notice_sent: boolean;
  created_at: string;
  // --- Tokenized collateral (per-invoice MPT split into shares) ---------------
  token_issuance_id: string; // per-invoice MPT id (empty until tokenized)
  total_shares: number;
  pledged_shares: number; // escrowed to the pool as collateral
  retained_shares: number; // kept by the exporter (skin in the game)
  escrow_owner_address: string;
  escrow_sequence: number | null;
  escrow_condition: string;
  collateral_status: CollateralStatus;
  tokenize_tx_hash: string;
  pledge_tx_hash: string;
  collateral_tx_hash: string;
}

export type CollateralStatus = "none" | "pledged" | "released" | "claimed";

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
  collection_account: string;
  holdback_amount: string;
  fx: FxLeg | null;
  loan: {
    loan_id: string;
    tx_hash: string;
    explorer_url: string;
    broker_id: string;
    vault_id: string;
  };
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
  holdback_released: string;
  holdback_currency: string;
  pool_available_before: string | null;
  pool_available_after: string | null;
  pool_tvl_after: string | null;
  network: string;
  validated: boolean;
}

// --- Tokenized collateral results --------------------------------------------
export interface TokenizeOpts {
  shares?: number;
  pledge_fraction?: number;
  cancel_after_seconds?: number;
}

export interface TokenizeResult {
  invoice: Invoice;
  issuance_id: string;
  total_shares: number;
  pledged_shares: number;
  retained_shares: number;
  exporter_kept_shares: number;
  pledge_fraction: number;
  escrow: {
    owner: string;
    destination: string;
    sequence: number | null;
    condition: string;
    cancel_after_seconds: number;
    tokenize_tx: string;
    pledge_tx: string;
  };
  network: string;
}

export interface ClaimCollateralResult {
  invoice: Invoice;
  claimed_shares: number;
  pool_shares_now: number;
  tx_hash: string;
  explorer_url: string;
}

export interface ReleaseCollateralResult {
  invoice: Invoice;
  released_shares: number;
  exporter_shares_now: number;
  tx_hash: string;
  explorer_url: string;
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
  exporter?: number;
  cfdi_uuid?: string;
}

// --- Exporter onboarding -----------------------------------------------------
export interface Exporter {
  id: number;
  name: string;
  rfc: string;
  email: string;
  country: string;
  wallet_address: string;
  kyc_status: "pending" | "verified";
  credential_tx: string;
  credential_explorer_url: string;
  bank_clabe: string;
  onboarding_complete: boolean;
  created_at: string;
}

// --- The financing offer -----------------------------------------------------
export interface Offer {
  invoice: number;
  decision: "APPROVE" | "REVIEW" | "DECLINE";
  advance_rate: string;
  advance_amount: string;
  holdback_amount: string;
  fee_amount: string;
  fee_pct: string;
  apr: string | null;
  payout_currency: "USD" | "MXN";
  you_get_now: string;
  you_get_at_settlement: string;
  risk_score: string;
  band: string;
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

// --- Float Yield: tranched structured product ("Fund") -----------------------
// All numeric fields come back as STRINGS. APR / probability fields are decimals
// (0.10 means 10%).
export interface FundPool {
  id: number;
  name: string;
  junior_issuance_id: string;
  junior_issuer_address: string;
  target_leverage: string;
  senior_coupon_apr: string;
  gross_spread_apr: string;
  mgmt_fee_apr: string;
  advance_rate: string;
  base_default_prob: string;
  recovery_rate: string;
  correlation: string;
  stress_default_mult: string;
  cycle_days: number;
  avg_invoice_face: string;
}

export interface FundOnchain {
  vault_id: string;
  loan_broker_id: string;
  junior_issuance_id: string;
  issuer_address: string;
  broker_address: string;
  broker_explorer_url: string;
}

export interface SeniorLender {
  name: string;
  address: string;
  deposited: string;
}

export interface JuniorLender {
  id: number;
  name: string;
  address: string;
  committed: string;
  junior_tokens: string;
  cover_tx_hash: string;
  mint_tx_hash: string;
  created_at: string;
}

export interface SeniorTranche {
  label: string;
  capital: string;
  token: string;
  coupon_apr: string;
  realised_apr: string;
  impairment_prob: string;
  lenders: SeniorLender[];
}

export interface JuniorTranche {
  label: string;
  capital: string;
  token: string;
  issuance_id: string;
  target_apr: string;
  compounded_apy: string;
  var95: string;
  cvar95: string;
  wipeout_prob: string;
  lenders: JuniorLender[];
}

export interface ExporterTranche {
  label: string;
  first_loss_pct: string;
  advance_rate: string;
}

export interface FundStructure {
  book_size: string;
  leverage: string;
  target_leverage: string;
  cover_ratio: string;
  deployed_senior: string;
  idle_senior: string;
  carry_positive: boolean;
}

export interface FundWaterfall {
  gross_income: string;
  mgmt_fee: string;
  expected_loss: string;
  senior_coupon: string;
  junior_residual: string;
  junior_roe_cycle: string;
  cycle_days: number;
}

export interface FundStress {
  stress_default_prob: string;
  stress_loss: string;
  junior_pnl: string;
  junior_wiped: boolean;
  senior_loss: string;
}

export interface OnchainLoan {
  loan_id: string;
  tx_hash: string;
  principal: string;
  borrower: string;
  explorer_url?: string;
}

export interface EngineRunRecord {
  id: number;
  label: string;
  onchain_advances: number;
  onchain_principal: string;
  onchain_loans: OnchainLoan[];
  senior_capital?: string;
  junior_capital?: string;
  book_size: string;
  leverage: string;
  cover_ratio: string;
  gross_income: string;
  expected_loss: string;
  senior_coupon: string;
  junior_residual: string;
  senior_apr: string;
  junior_apr: string;
  junior_apy: string;
  junior_var95: string;
  junior_cvar95: string;
  junior_wipeout_prob: string;
  senior_impair_prob: string;
  carry_positive: boolean;
  created_at: string;
}

export interface FundStack {
  pool: FundPool;
  network: string;
  onchain: FundOnchain;
  tranches: {
    senior: SeniorTranche;
    junior: JuniorTranche;
    exporter: ExporterTranche;
  };
  structure: FundStructure;
  waterfall: FundWaterfall;
  stress: FundStress;
  runs: EngineRunRecord[];
}

export type FundStatus =
  | ({ seeded: true } & FundStack)
  | { seeded: false; detail: string };

export interface SeniorDepositResult {
  name?: string;
  deposited?: string;
  tx_hash?: string;
  explorer_url: string;
  stack: { seeded?: boolean } & FundStack;
}

export interface JuniorDepositResult {
  name?: string;
  committed?: string;
  junior_tokens?: string;
  cover_tx_hash?: string;
  mint_tx_hash?: string;
  cover_explorer_url: string;
  mint_explorer_url: string;
  stack: { seeded?: boolean } & FundStack;
}

export interface EngineRunResult {
  run: EngineRunRecord;
  stack: { seeded?: boolean } & FundStack;
}

export interface EngineRunsResult {
  runs: EngineRunRecord[];
}

const emptyPost = { method: "POST", body: JSON.stringify({}) } satisfies RequestInit;

export const api = {
  listInvoices: (exporterId?: number) =>
    request<Invoice[]>(
      exporterId != null ? `/invoices/?exporter=${exporterId}` : "/invoices/",
    ),
  createInvoice: (body: NewInvoice) =>
    request<Invoice>("/invoices/", { method: "POST", body: JSON.stringify(body) }),
  getOffer: (invoiceId: number) => request<Offer>(`/invoices/${invoiceId}/offer/`),
  financeInvoice: (id: number) =>
    request<FinanceResult>(`/invoices/${id}/finance/`, { method: "POST" }),
  settleInvoice: (id: number) =>
    request<SettleResult>(`/invoices/${id}/settle/`, { method: "POST" }),
  // Tokenize the receivable into shares and pledge a fraction to the pool.
  tokenizeInvoice: (id: number, opts?: TokenizeOpts) =>
    request<TokenizeResult>(`/invoices/${id}/tokenize/`, {
      method: "POST",
      body: JSON.stringify(opts ?? {}),
    }),
  // Repay path: release pledged shares back to the exporter (after lock window).
  releaseCollateral: (id: number) =>
    request<ReleaseCollateralResult>(`/invoices/${id}/collateral/release/`, emptyPost),
  // Default path: pool claims the pledged shares on default.
  claimCollateral: (id: number) =>
    request<ClaimCollateralResult>(`/invoices/${id}/collateral/claim/`, emptyPost),
  // Exporter onboarding (signup → KYC → bank). Identity is by id (localStorage).
  signup: (body: { name: string; rfc: string; email: string }) =>
    request<Exporter>("/exporters/signup/", { method: "POST", body: JSON.stringify(body) }),
  runKyc: (id: number) =>
    request<Exporter>(`/exporters/${id}/kyc/`, emptyPost),
  connectBank: (id: number, clabe: string) =>
    request<Exporter>(`/exporters/${id}/bank/`, {
      method: "POST",
      body: JSON.stringify({ clabe }),
    }),
  getExporter: (id: number) => request<Exporter>(`/exporters/${id}/`),
  listExporters: () => request<Exporter[]>("/exporters/"),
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
  // Float Yield — the tranched structured product on top of the vault/broker.
  getFund: () => request<FundStatus>("/fund/"),
  depositSenior: (name: string, amount: string) =>
    request<SeniorDepositResult>("/fund/senior/deposit/", {
      method: "POST",
      body: JSON.stringify({ name, amount }),
    }),
  depositJunior: (name: string, amount: string) =>
    request<JuniorDepositResult>("/fund/junior/deposit/", {
      method: "POST",
      body: JSON.stringify({ name, amount }),
    }),
  runEngine: (advances: number) =>
    request<EngineRunResult>("/fund/engine/run/", {
      method: "POST",
      body: JSON.stringify({ advances }),
    }),
  getRuns: () => request<EngineRunsResult>("/fund/runs/"),
};
