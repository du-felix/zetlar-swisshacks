// REAL backend client — talks to the live Django API (apps/invoices, apps/underwrite,
// apps/xrpl_gateway). Base URL from VITE_API_BASE_URL (Railway in prod, localhost in dev).
// This is the seam: screens call these, the data persists in Postgres/Supabase.

const BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

export interface ApiInvoice {
  id: number;
  reference: string;
  debtor_name: string;
  debtor_country: string;
  creditor_name: string;
  creditor_address?: string;
  creditor_country: string;
  amount: string;
  currency: string;
  cfdi_uuid?: string;
  issuer_rfc?: string; // exporter's Mexican tax ID
  receiver_rfc?: string; // buyer's tax ID
  status: "draft" | "financed" | "settled" | "cancelled";
  due_date: string | null;
  advance_rate: string;
  payout_currency: string;
  financed_amount: string | null;
  payout_amount: string | null;
  financed_by?: "agent" | "manual" | "";
  financing_tx_hash: string;
  fx_tx_hash?: string;
  receivable_mpt_id?: string;
  receivable_mint_tx_hash?: string;
  settlement_tx_hash: string;
  created_at: string;
  updated_at?: string;
  /** Stamped when status → financed (added server-side). Falls back to updated_at on older rows. */
  financed_at?: string | null;
  /** Stamped when status → settled. */
  settled_at?: string | null;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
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

/** DRF pagination envelope. Some list endpoints page, others return a bare array. */
interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
function unwrap<T>(d: T[] | Paginated<T>): T[] {
  return Array.isArray(d) ? d : d?.results ?? [];
}

export async function listInvoices(): Promise<ApiInvoice[]> {
  return unwrap(await req<ApiInvoice[] | Paginated<ApiInvoice>>("/invoices/"));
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

/** Run the real underwriting pipeline (verify → buyer-anchored assess). */
export interface SatSignal { estado?: string | null; efos_flagged?: boolean; es_cancelable?: string | null; estatus_cancelacion?: string | null; source?: string; error?: string | null }
export interface RugSignal { pledged?: boolean; holder?: string | null; garantia_folio?: string | null; source?: string }
export interface PaymentSignal { state?: string; method?: string; complemento_found?: boolean; outstanding_balance?: string | null; pay_date?: string | null; source?: string }
export interface Layer { score: number; weight: number; note?: string; flags?: string[] }
export interface Economics { face_value?: number; advance?: number; discount_fee?: number; funding_cost?: number; insurance_cost?: number; expected_loss?: number; net_profit?: number; net_spread_annualized?: number; term_days?: number; insured?: boolean }
export interface ELDetail { pd?: number; lgd?: number; ead?: number; expected_loss?: number; el_rate?: number; insured?: boolean }
export interface Breakdown {
  pd?: number;
  advance_rate_base_uninsured?: number;
  insurance_used?: boolean;
  portfolio_reserve_rate?: number;
  layers?: { buyer?: Layer; invoice_behavior?: Layer; exporter?: Layer };
  economics?: Economics;
  expected_loss?: ELDetail;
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

/** Originate the advance on-chain (XLS-66 loan via the vault). Slow + real. */
export function financeInvoice(id: number, payoutCurrency = "USD"): Promise<ApiInvoice> {
  return req<ApiInvoice>(`/invoices/${id}/finance/`, {
    method: "POST",
    body: JSON.stringify({ payout_currency: payoutCurrency }),
  });
}

export interface PoolInfo {
  tvl?: number;
  available?: number;
  deployed?: number;
  [k: string]: unknown;
}
export function getPool(): Promise<PoolInfo> {
  return req<PoolInfo>("/xrpl/pool/");
}

// --------------------------------------------------------------------------- //
// Risk assessments — bulk read for portfolio / entity roll-ups.               //
// One call returns every saved assessment; join to invoices by `invoice` id.  //
// --------------------------------------------------------------------------- //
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

/** Every saved risk assessment. Join by `invoice` id. */
export async function listAssessments(): Promise<RiskAssessmentRow[]> {
  return unwrap(await req<RiskAssessmentRow[] | Paginated<RiskAssessmentRow>>("/risk/assessments/"));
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
