// REAL backend client — talks to the live Django API (apps/invoices, apps/underwrite,
// apps/xrpl_gateway). Base URL from VITE_API_BASE_URL (Railway in prod, localhost in dev).
// This is the seam: screens call these, the data persists in Postgres/Supabase.

const BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

// Shared platform secret for protected write endpoints (money-out / KYC /
// connectors). Empty in dev/demo → header omitted and those endpoints stay open;
// set VITE_API_KEY (matching the backend PLATFORM_API_KEY) in prod to authorize.
const API_KEY = import.meta.env.VITE_API_KEY ?? "";

/** Merge the platform API key into a header set when one is configured. */
function withApiKey(headers: Record<string, string> = {}): Record<string, string> {
  return API_KEY ? { ...headers, "X-API-Key": API_KEY } : headers;
}

export interface ApiInvoice {
  id: number;
  reference: string;
  debtor_name: string;
  debtor_country: string;
  creditor_name: string;
  creditor_address?: string; // exporter payout wallet (XRPL)
  creditor_country: string;
  amount: string;
  currency: string;
  cfdi_uuid?: string;
  issuer_rfc?: string; // exporter's Mexican tax ID
  receiver_rfc?: string; // buyer's tax ID
  status: "draft" | "financed" | "settled" | "defaulted" | "cancelled";
  due_date: string | null;
  advance_rate: string;
  payout_currency: string;
  financed_amount: string | null;
  payout_amount: string | null;
  fx_rate: string | null;
  loan_id: string;
  financing_tx_hash: string;
  fx_tx_hash: string;
  receivable_mpt_id: string;
  receivable_mint_tx_hash: string;
  financed_by: string;
  settlement_tx_hash: string;
  // --- on-chain credit memory (encrypted attestations on XRPL) ---
  attestation_tx_hash?: string;       // the invoice, anchored on-chain
  attestation_hash?: string;          // public integrity commitment
  contract_tx_hash?: string;          // financing contract offered to the buyer
  contract_hash?: string;
  contract_accepted?: boolean;        // buyer accepted the contract on-chain
  contract_accept_tx_hash?: string;
  default_tx_hash?: string;
  created_at: string;
  updated_at?: string;
  /** Stamped when status → financed (server-side). Falls back to updated_at on older rows. */
  financed_at?: string | null;
  /** Stamped when status → settled. */
  settled_at?: string | null;
  // --- fractional collateral (tokenized receivable shares pledged to the pool) ---
  token_issuance_id?: string;
  total_shares?: number | string | null;
  pledged_shares?: number | string | null;
  retained_shares?: number | string | null;
  escrow_condition?: string | null;
  collateral_status?: "none" | "pledged" | "released" | "claimed";
  tokenize_tx_hash?: string;
  pledge_tx_hash?: string;
  collateral_tx_hash?: string;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: withApiKey({
      "Content-Type": "application/json",
      ...(init?.headers as Record<string, string> | undefined),
    }),
  });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      detail = body.detail || JSON.stringify(body);
    } catch { /* ignore */ }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** DRF paginated envelope. */
export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface InvoiceQuery {
  status?: string; // one or comma-separated lifecycle states
  queue?: "open"; // actionable set only (draft + financed)
  creditor?: string; // server-side tenant scoping
  financed_by?: "agent" | "manual";
  q?: string; // search reference / buyer / exporter
  page?: number;
  limit?: number;
}

function qstring(query: InvoiceQuery): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v != null && v !== "") p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Paginated, filterable invoice list. Never returns the full table. */
export function listInvoices(query: InvoiceQuery = {}): Promise<Page<ApiInvoice>> {
  return req<Page<ApiInvoice>>(`/invoices/${qstring(query)}`);
}

/**
 * Walk pagination to get every matching invoice — needed for the cross-entity
 * roll-ups on the tenant/buyer 360 pages (the only place we deliberately read
 * the whole set). Honours the same filters; capped to avoid runaway loops.
 */
export async function fetchAllInvoices(query: InvoiceQuery = {}): Promise<ApiInvoice[]> {
  const out: ApiInvoice[] = [];
  const limit = query.limit ?? 200;
  for (let page = 1; page <= 50; page++) {
    const res = await listInvoices({ ...query, page, limit });
    out.push(...res.results);
    if (!res.next) break;
  }
  return out;
}

export interface InvoiceStats {
  total: number;
  open_count: number;
  open_exposure: string;
  by_status: Record<string, { count: number; amount: string }>;
}

/** Aggregate counts + sums, computed in the DB. Honours the same filters. */
export function getInvoiceStats(query: InvoiceQuery = {}): Promise<InvoiceStats> {
  return req<InvoiceStats>(`/invoices/stats/${qstring(query)}`);
}

export interface CreateInvoiceInput {
  debtor_name: string;        // the US buyer (recipient who owes)
  creditor_name: string;      // the exporter (tenant)
  amount: string;
  currency?: string;
  payout_currency?: string;
  due_date?: string;          // YYYY-MM-DD
  reference?: string;
}

export function createInvoice(input: CreateInvoiceInput): Promise<ApiInvoice> {
  const reference = input.reference || `INV-2026-${Math.floor(1000 + Math.random() * 8999)}`;
  return req<ApiInvoice>("/invoices/", {
    method: "POST",
    body: JSON.stringify({ currency: "USD", payout_currency: "USD", ...input, reference }),
  });
}

export function deleteInvoice(id: number): Promise<void> {
  return req<void>(`/invoices/${id}/`, { method: "DELETE" });
}

// --- connections (Belvo bank/SAT + accounting) -------------------------------
export interface ConnectionCard {
  connector_key: string;
  provider: string;
  category: "bank" | "sat" | "accounting";
  name: string;
  blurb: string;
  unlocks: string;
  status: "disconnected" | "connected" | "error";
  label: string;
  metadata: Record<string, unknown>;
}
export interface ConnectionsResp {
  tenant: string;
  belvo_live: boolean;
  connections: ConnectionCard[];
}
export interface BankAccount {
  id: string;
  institution: string;
  name: string;
  category: string;
  currency: string;
  clabe: string;
  identifier_kind: string;
  balance_current: string;
}

export function getConnections(tenant: string): Promise<ConnectionsResp> {
  return req<ConnectionsResp>(`/integrations/connections/?tenant=${encodeURIComponent(tenant)}`);
}
export function connectConnection(
  tenant: string,
  connectorKey: string,
  opts?: { link_id?: string; label?: string; metadata?: Record<string, unknown> },
): Promise<ConnectionCard> {
  return req<ConnectionCard>("/integrations/connections/connect/", {
    method: "POST",
    body: JSON.stringify({ tenant, connector_key: connectorKey, ...opts }),
  });
}
export function disconnectConnection(tenant: string, connectorKey: string): Promise<void> {
  return req<void>("/integrations/connections/disconnect/", {
    method: "POST",
    body: JSON.stringify({ tenant, connector_key: connectorKey }),
  });
}
export function getBelvoWidgetToken(category: string): Promise<{ mode: string; access: string; detail?: string }> {
  return req("/integrations/belvo/widget-token/", {
    method: "POST",
    body: JSON.stringify({ category }),
  });
}
export function getBankAccounts(tenant: string): Promise<{ accounts: BankAccount[]; live: boolean }> {
  return req(`/integrations/belvo/accounts/?tenant=${encodeURIComponent(tenant)}`);
}
export function importBelvoInvoices(
  tenant: string,
  creditorName: string,
  connectorKey: string,
): Promise<{ imported: number; skipped: number; total: number }> {
  return req("/integrations/belvo/import/", {
    method: "POST",
    body: JSON.stringify({ tenant, creditor_name: creditorName, connector_key: connectorKey }),
  });
}

// --- wallet sign-in: non-custodial address proof via Xaman (XUMM) ------------
export interface WalletConnectStart {
  uuid: string;
  qr_png: string | null; // live: PNG url to render; stub: null
  deeplink: string | null;
  live: boolean;
}
export interface WalletConnectStatus {
  resolved: boolean;
  signed: boolean;
  cancelled?: boolean;
  expired?: boolean;
  account: string | null; // the proven XRPL address once signed
  live: boolean;
  funded: boolean;
  balance_xrp: string | null;
  explorer_url: string | null;
}
export function startWalletConnect(): Promise<WalletConnectStart> {
  return req<WalletConnectStart>("/xrpl/wallet/connect/", { method: "POST", body: "{}" });
}
export function getWalletConnectStatus(uuid: string): Promise<WalletConnectStatus> {
  return req<WalletConnectStatus>(`/xrpl/wallet/connect/${encodeURIComponent(uuid)}/`);
}

// --- banking core: balance + payouts to bank (CLABE) -------------------------
export interface Balance {
  available: string;
  in_transit: string;
  received: string;
  paid_out: string;
  mxn_available: string;
  currency: string;
}
export interface FxQuote {
  pair: string; mid_price: string; our_rate: string; our_fee_pct: string;
  bank_rate: string; bank_spread_pct: string; usd_in: string;
  our_mxn_out: string; bank_mxn_out: string; you_keep_extra_mxn: string;
}
export interface Conversion {
  id: number; usd_amount: string; mxn_amount: string; rate: string; created_at: string;
}
export function getFxQuote(usd: number): Promise<FxQuote> {
  return req<FxQuote>(`/xrpl/fx/?usd=${usd}`);
}
export function getConversions(creditor: string): Promise<{ conversions: Conversion[] }> {
  return req(`/conversions/?creditor=${encodeURIComponent(creditor)}`);
}
export function convertCurrency(creditor: string, usd: string): Promise<{ conversion: Conversion; balance: Balance }> {
  return req("/conversions/", { method: "POST", body: JSON.stringify({ creditor_name: creditor, usd }) });
}
export interface Payout {
  id: number;
  amount: string;
  currency: string;
  clabe: string;
  institution: string;
  status: string;
  spei_ref: string;
  value_date: string | null;
  created_at: string;
}
export function getBalance(creditor: string): Promise<Balance> {
  return req<Balance>(`/balance/?creditor=${encodeURIComponent(creditor)}`);
}
export function getPayouts(creditor: string): Promise<{ payouts: Payout[] }> {
  return req(`/payouts/?creditor=${encodeURIComponent(creditor)}`);
}
export function createPayout(input: {
  creditor_name: string;
  amount: string;
  clabe?: string;
  institution?: string;
  currency?: string;
}): Promise<{ payout: Payout; balance: Balance }> {
  return req("/payouts/", { method: "POST", body: JSON.stringify(input) });
}

/** Run the real underwriting pipeline (verify → buyer-anchored assess). */
export interface SatSignal { estado?: string | null; efos_flagged?: boolean; es_cancelable?: string | null; estatus_cancelacion?: string | null; source?: string; error?: string | null }
export interface RugSignal { pledged?: boolean; holder?: string | null; garantia_folio?: string | null; source?: string }
export interface PaymentSignal { state?: string; method?: string; complemento_found?: boolean; outstanding_balance?: string | null; pay_date?: string | null; source?: string }
export interface Layer { score: number; weight: number; note?: string; flags?: string[] }
export interface Economics { face_value?: number; advance?: number; discount_fee?: number; funding_cost?: number; insurance_cost?: number; expected_loss?: number; net_profit?: number; net_spread_annualized?: number; term_days?: number; insured?: boolean }
export interface ELDetail { pd?: number; lgd?: number; ead?: number; expected_loss?: number; el_rate?: number; insured?: boolean }
export interface TrackRecord {
  prior_deals: number;
  prior_repaid: number;
  prior_defaults: number;
  defaulted_amount: number;
  pd_add: number;
  advance_adjustment: number;
  source: string;
}
export interface Breakdown {
  pd?: number;
  advance_rate_base_uninsured?: number;
  insurance_used?: boolean;
  portfolio_reserve_rate?: number;
  layers?: { buyer?: Layer; invoice_behavior?: Layer; exporter?: Layer };
  economics?: Economics;
  expected_loss?: ELDetail;
  track_record?: TrackRecord;     // on-chain credit history, read off XRPL
  blocked_at?: string;
}
export interface UnderwriteResult {
  invoice?: string;
  decision: "APPROVE" | "REVIEW" | "DECLINE";
  fundable: boolean;
  advance_rate: number;
  limit?: number;
  expected_loss: number;
  priced_spread: number;
  requires_insurance: boolean;
  score: number;
  reasons: string[];
  verification: {
    approved: boolean;
    reasons: string[];
    signals: { sat?: SatSignal; rug?: RugSignal; payment?: PaymentSignal; registry?: { active?: boolean } };
  };
  breakdown?: Breakdown;
}

/** POST = (re)run + persist the assessment. */
export function underwrite(invoiceId: number): Promise<UnderwriteResult> {
  return req<UnderwriteResult>(`/underwrite/invoices/${invoiceId}/`, { method: "POST" });
}

/** GET = read the saved assessment (computes on first read, never mutates). */
export function getUnderwriting(invoiceId: number): Promise<UnderwriteResult> {
  return req<UnderwriteResult>(`/underwrite/invoices/${invoiceId}/`);
}

/** One on-chain artifact reference (tx hash + explorer link). */
export interface OnChainRef {
  tx_hash: string;
  explorer_url: string;
  hash?: string;
}

/** The encrypted-on-chain credit memory written alongside an advance/settlement. */
export interface CreditMemory {
  invoice_attestation?: OnChainRef;
  contract?: OnChainRef & { buyer_address?: string; accepted?: boolean };
  credit_event?: { event: string; tx_hash: string; explorer_url: string };
}

/** Result of originating an advance — the updated invoice + the on-chain loan. */
export interface FinanceResult {
  invoice: ApiInvoice;
  principal_usd: string;
  fee_usd: string;
  net_advance_usd: string;
  payout_currency: string;
  payout_amount: string;
  loan: {
    loan_id: string;
    tx_hash: string;
    explorer_url: string;
    broker_id: string;
    vault_id: string;
  };
  credit_memory?: CreditMemory;
}

/** Originate the advance on-chain (XLS-66 loan via the vault). Slow + real. */
export function financeInvoice(id: number, payoutCurrency = "USD"): Promise<FinanceResult> {
  return req<FinanceResult>(`/invoices/${id}/finance/`, {
    method: "POST",
    body: JSON.stringify({ payout_currency: payoutCurrency }),
  });
}

/** Result of settling at maturity — buyer repays, loan repaid to the vault + yield. */
export interface SettleResult {
  invoice: ApiInvoice;
  buyer_paid_usd: string;
  buyer_payment_tx_hash: string;
  repayment_usd: string;
  repayment_tx_hash: string;
  explorer_url: string;
  holdback_usd: string;
  holdback_tx_hash: string | null;
  holdback_explorer_url: string | null;
  pool_available_after?: string;
  pool_tvl_after?: string;
  network: string;
  validated: boolean;
}

/** Settle a financed invoice on-chain (XLS-66 loan repayment → lender yield). */
export function settleInvoice(id: number): Promise<SettleResult> {
  return req<SettleResult>(`/invoices/${id}/settle/`, { method: "POST" });
}

// --- On-chain credit memory (apps/xrpl_gateway + apps/risk) -------------------
// The US buyer accepts the financing contract on-chain; an operator can mark a
// default (which is then remembered in the exporter's on-chain credit history);
// and the underwriter can read that decrypted history back.

export interface ContractAcceptResult {
  invoice: ApiInvoice;
  accepted: boolean;
  buyer_address: string;
  tx_hash: string;
  explorer_url: string;
  contract_hash: string;
  network: string;
}

/** The US buyer accepts the on-chain financing contract (XLS-70 CredentialAccept). */
export function acceptContract(id: number): Promise<ContractAcceptResult> {
  return req<ContractAcceptResult>(`/invoices/${id}/accept-contract/`, emptyPost);
}

export interface DefaultResult {
  invoice: ApiInvoice;
  defaulted: boolean;
  loss_usd: string;
  default_tx_hash: string;
  explorer_url: string;
  credit_memory?: CreditMemory;
  network: string;
  validated: boolean;
}

/** Mark a financed invoice defaulted on-chain → recorded in the credit history. */
export function defaultInvoice(id: number): Promise<DefaultResult> {
  return req<DefaultResult>(`/invoices/${id}/default/`, emptyPost);
}

/** One decrypted credit event off the exporter's on-chain history. */
export interface CreditHistoryEvent {
  event: string;            // FINANCED | REPAID | DEFAULTED
  ref?: string;
  amount?: string;
  currency?: string;
  at?: string;
  tx_hash?: string;
  ledger_index?: number;
  explorer_url?: string | null;
}

export interface ExporterHistory {
  address: string;
  summary: {
    prior_deals: number;
    repaid: number;
    defaults: number;
    defaulted_amount: number;
    verdict: string;
  };
  events: CreditHistoryEvent[];
}

/** Read an exporter's decrypted on-chain credit history (platform-only view). */
export function getExporterHistory(address: string): Promise<ExporterHistory> {
  return req<ExporterHistory>(`/risk/exporters/${address}/history/`);
}

/** Live lender-pool state, read straight from the XRPL ledger (XLS-65 vault +
 *  XLS-66 broker + XLS-30 AMM). All money fields are decimal strings. */
export interface PoolStatus {
  seeded: boolean;
  detail?: string;
  network?: string;
  asset_currency?: string;
  tvl?: string;
  available?: string;
  deployed?: string;
  utilization_pct?: string;
  cover_available?: string | null;
  lenders?: { name: string; address: string; deposited: string }[];
  invoices_financed?: number;
  invoices_settled?: number;
  total_financed?: string;
  fx?: {
    pair: string;
    mid_price: string | null;
    base_reserve: string | null;
    quote_reserve: string | null;
    trading_fee_pct: string;
  };
  ids?: {
    vault_id: string;
    loan_broker_id: string;
    issuer: string;
    vault_account: string;
    mm_account: string;
  };
  explorer?: { vault_account: string; mm_account: string };
}
export function getPool(): Promise<PoolStatus> {
  return req<PoolStatus>("/xrpl/pool/");
}

// --- Autonomous underwriting agent (apps/agent) ------------------------------
// The operator-cockpit "Agent" screen reads status, runs cycles, and edits the
// guardrail policy. The agent funds APPROVE-gated invoices on-chain itself.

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

const emptyPost: RequestInit = { method: "POST", body: JSON.stringify({}) };

export function agentStatus(): Promise<AgentStatus> {
  return req<AgentStatus>("/agent/status/");
}
export function agentDecisions(): Promise<AgentDecision[]> {
  return req<AgentDecision[]>("/agent/decisions/");
}
export function agentTick(): Promise<AgentTickResult> {
  return req<AgentTickResult>("/agent/tick/", emptyPost);
}
export function updateAgentPolicy(
  body: Partial<AgentPolicy>,
): Promise<{ policy: AgentPolicy; changed: string[] }> {
  return req<{ policy: AgentPolicy; changed: string[] }>("/agent/policy/", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export type ConfirmationMode = "buyer_only" | "buyer_and_bank";

export interface ConfirmationStatus {
  status: "pending" | "partially_signed" | "confirmed" | "declined" | "expired";
  mode: ConfirmationMode;
  both_signed: boolean;
  is_complete: boolean;
  bank_required: boolean;
  buyer_signer_name: string;
  buyer_signed_at: string | null;
  bank_signer_name: string;
  bank_signed_at: string | null;
  credential_tx_hash: string;
  credential_accepted: boolean;
}

export interface ConfirmDocument {
  role: "buyer" | "bank";
  status: string;
  signed: { buyer: boolean; bank: boolean };
  document: {
    reference: string;
    buyer_name: string;
    seller_name: string;
    amount: string;
    currency: string;
    due_date: string | null;
    text: string;
  };
}

export interface EmailReceipt {
  role: "buyer" | "bank";
  to_name: string;
  to_email: string;
  subject: string;
}

export function openConfirmation(invoiceId: number, mode?: ConfirmationMode) {
  return req<{
    confirmation: ConfirmationStatus;
    buyer_link: string;
    bank_link: string;
    emails: EmailReceipt[];
  }>(`/invoices/${invoiceId}/confirmation/`, {
    method: "POST",
    body: JSON.stringify(mode ? { mode } : {}),
  });
}

// Operator-only outbox: every signing e-mail sent to a counterparty, WITH the
// signing link. The super-admin holds all the codes here.
export interface OutboxEmail {
  id: number;
  role: "buyer" | "bank";
  to_name: string;
  to_email: string;
  subject: string;
  link: string;
  sent_at: string;
  invoice_reference: string;
  buyer_name: string;
  seller_name: string;
  amount: string;
  currency: string;
  confirmation_status: ConfirmationStatus["status"];
  signed: boolean;
  signed_at: string | null;
  signer_name: string;
}

export function listConfirmationOutbox() {
  return req<{ emails: OutboxEmail[] }>(`/invoices/confirmation-outbox/`);
}

export function getConfirmation(invoiceId: number) {
  // no-store: this is polled for live signing status — never serve a cached copy.
  return req<{ confirmation: ConfirmationStatus }>(
    `/invoices/${invoiceId}/confirmation/`,
    { cache: "no-store" },
  );
}

export function getConfirmDoc(token: string) {
  return req<ConfirmDocument>(`/confirm/${token}/`);
}

// --- Risk assessments + on-chain KYC (operator 360 pages) --------------------

export interface BreakdownFactor {
  key: string;
  label: string;
  weight: number;
  score: number;
  contribution?: number;
  note?: string;
}

export interface RiskAssessmentRow {
  invoice: number; // invoice id
  invoice_reference: string;
  invoice_status: string;
  score: string; // "72.50"
  band: string; // "A".."F"
  decision: "APPROVE" | "REVIEW" | "DECLINE";
  recommended_advance_rate: string;
  default_probability: string; // "0.0340"
  implied_apr: string | null;
  breakdown: BreakdownFactor[];
  reasons: string[];
  created_at: string;
}

function unwrap<T>(d: T[] | Page<T>): T[] {
  return Array.isArray(d) ? d : d?.results ?? [];
}

/** Every saved risk assessment (handles array or paginated). Join by `invoice` id. */
export async function listAssessments(): Promise<RiskAssessmentRow[]> {
  return unwrap(await req<RiskAssessmentRow[] | Page<RiskAssessmentRow>>("/risk/assessments/"));
}

export interface CredentialStatus {
  address: string;
  verified: boolean;
  type?: string;
  issuer?: string;
}

/** On-chain KYC status (XLS-70) for an exporter wallet. Best-effort. */
export function getCredentials(address: string): Promise<CredentialStatus> {
  return req<CredentialStatus>(`/xrpl/credentials/${address}/`);
}

export interface KycIssueResult extends CredentialStatus {
  issue_tx?: string;
  accept_tx?: string;
  explorer_url?: string | null;
  simulated?: boolean;
  detail?: string;
}

/** Run on-chain KYC issuance (XLS-70): issuer attests, exporter accepts. */
export function issueKyc(address: string): Promise<KycIssueResult> {
  return req<KycIssueResult>(`/xrpl/credentials/${address}/issue/`, { method: "POST" });
}

// --- KYC documents (uploaded to object storage; Supabase Storage in prod) -----

export interface KycDocument {
  id: number;
  subject: string;
  exporter_name: string;
  doc_type: string;
  original_name: string;
  content_type: string;
  size: number;
  uploaded_at: string;
  url: string | null; // public file URL
}

/** List uploaded KYC documents for an exporter (keyed by wallet address or name). */
export function listKycDocuments(subject: string): Promise<KycDocument[]> {
  return req<KycDocument[]>(`/kyc/${encodeURIComponent(subject)}/documents/`);
}

/** Upload one KYC document (multipart → object storage). */
export async function uploadKycDocument(
  subject: string,
  docType: string,
  file: File,
  exporterName?: string,
): Promise<KycDocument> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("doc_type", docType);
  if (exporterName) fd.append("exporter_name", exporterName);
  // Note: no Content-Type header — the browser sets the multipart boundary.
  const res = await fetch(`${BASE}/kyc/${encodeURIComponent(subject)}/documents/`, {
    method: "POST",
    body: fd,
    headers: withApiKey(),
  });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const b = await res.json();
      detail = b.detail || detail;
    } catch { /* ignore */ }
    throw new Error(detail);
  }
  return (await res.json()) as KycDocument;
}

export function deleteKycDocument(subject: string, id: number): Promise<void> {
  return req<void>(`/kyc/${encodeURIComponent(subject)}/documents/${id}/`, { method: "DELETE" });
}

export function signConfirmation(
  token: string,
  signer_name: string,
  decision: "sign" | "decline" = "sign",
) {
  return req<{ role: string; status: string; signed: { buyer: boolean; bank: boolean } }>(
    `/confirm/${token}/sign/`,
    { method: "POST", body: JSON.stringify({ signer_name, decision }) },
  );
}

// --- Zetlar Yield: the tranched receivables fund (apps/exporters) -------------
// A structured product over the same on-chain advances: a protected senior
// tranche (XLS-65 vault) and a first-loss junior tranche (XLS-66 cover + JUNIOR
// MPT). All money fields are decimal STRINGS; APR / probability fields are
// decimals where 0.10 = 10%.

export interface TrancheLender {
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
  [k: string]: unknown;
}

export interface FundStack {
  pool: {
    id: number;
    name: string;
    junior_issuance_id: string;
    target_leverage: string;
    senior_coupon_apr: string;
    gross_spread_apr: string;
    advance_rate: string;
    cycle_days: string | number;
    [k: string]: unknown;
  };
  network: string;
  onchain: {
    vault_id: string;
    loan_broker_id: string;
    junior_issuance_id: string;
    broker_address: string;
    broker_explorer_url: string;
  };
  tranches: {
    senior: {
      label: string;
      capital: string;
      token: string;
      coupon_apr: string;
      realised_apr: string;
      impairment_prob: string;
      lenders: TrancheLender[];
    };
    junior: {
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
    };
    exporter: {
      label: string;
      first_loss_pct: string;
      advance_rate: string;
    };
  };
  structure: {
    book_size: string;
    leverage: string;
    target_leverage: string;
    cover_ratio: string;
    deployed_senior: string;
    idle_senior: string;
    carry_positive: boolean;
  };
  waterfall: {
    gross_income: string;
    mgmt_fee: string;
    expected_loss: string;
    senior_coupon: string;
    junior_residual: string;
    junior_roe_cycle: string;
    cycle_days: string | number;
  };
  stress: {
    stress_default_prob: string;
    stress_loss: string;
    junior_pnl: string;
    junior_wiped: boolean;
    senior_loss: string;
  };
  runs: EngineRunRecord[];
}

/** One on-chain loan originated in an engine run. */
export interface OnchainLoan {
  loan_id: string;
  tx_hash: string;
  principal: string;
  borrower?: string;
  explorer_url?: string;
}

export interface EngineRunRecord {
  id: number;
  label: string;
  onchain_advances: number;
  onchain_principal: string;
  book_size: string;
  leverage: string;
  senior_apr: string;
  junior_apr: string;
  junior_apy: string;
  junior_cvar95: string;
  junior_wipeout_prob: string;
  carry_positive: boolean;
  created_at: string;
  onchain_loans: OnchainLoan[];
}

/** GET /fund/ — seeded fund returns the full stack; otherwise a friendly detail. */
export type FundStatus = ({ seeded: true } & FundStack) | { seeded: false; detail: string };

export function getFund(): Promise<FundStatus> {
  return req<FundStatus>("/fund/");
}

export interface DepositResult {
  stack: FundStack & { seeded?: boolean };
  explorer_url?: string;
  cover_explorer_url?: string;
  mint_explorer_url?: string;
}

export function depositSenior(name: string, amount: string): Promise<DepositResult> {
  return req<DepositResult>("/fund/senior/deposit/", {
    method: "POST",
    body: JSON.stringify({ name, amount }),
  });
}

export function depositJunior(name: string, amount: string): Promise<DepositResult> {
  return req<DepositResult>("/fund/junior/deposit/", {
    method: "POST",
    body: JSON.stringify({ name, amount }),
  });
}

export interface EngineRunResult {
  stack: FundStack & { seeded?: boolean };
  run: EngineRunRecord;
}

export function runEngine(advances: number): Promise<EngineRunResult> {
  return req<EngineRunResult>("/fund/engine/run/", {
    method: "POST",
    body: JSON.stringify({ advances }),
  });
}

export function getRuns(): Promise<EngineRunRecord[]> {
  return req<EngineRunRecord[]>("/fund/runs/");
}

// --- Per-invoice fractional collateral (tokenize → pledge → claim/release) ----

export interface CollateralProof {
  invoice: ApiInvoice;
  issuance_id?: string;
  pledged_shares?: number | string;
  retained_shares?: number | string;
  tokenize_explorer_url?: string;
  pledge_explorer_url?: string;
  collateral_explorer_url?: string;
}

export interface TokenizeOptions {
  shares?: number;
  pledge_fraction?: number;
  cancel_after_seconds?: number;
}

/** Mint the receivable into fractional shares and pledge a fraction as collateral. */
export function tokenizeInvoice(id: number, opts: TokenizeOptions = {}): Promise<CollateralProof> {
  return req<CollateralProof>(`/invoices/${id}/tokenize/`, {
    method: "POST",
    body: JSON.stringify(opts),
  });
}

/** Claim the pledged collateral (invoice defaulted). */
export function claimCollateral(id: number): Promise<CollateralProof> {
  return req<CollateralProof>(`/invoices/${id}/collateral/claim/`, emptyPost);
}

/** Release the pledged collateral back to the exporter (invoice repaid). */
export function releaseCollateral(id: number): Promise<CollateralProof> {
  return req<CollateralProof>(`/invoices/${id}/collateral/release/`, emptyPost);
}
