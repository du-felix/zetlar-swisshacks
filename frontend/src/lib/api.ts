// Typed client for the Django backend API.
// Base URL is configurable via VITE_API_BASE_URL (see frontend/.env.example).

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`${res.status} ${res.statusText}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

export interface Health {
  status: string;
  service: string;
  xrpl_network: string;
  xrpl_json_rpc: string;
}

export interface XrplStatus {
  network: string;
  build_version: string;
  server_state: string;
  validated_ledger_index: number;
  base_fee_xrp: string;
}

export interface Wallet {
  id: number;
  label: string;
  address: string;
  public_key: string;
  network: string;
  is_custodial: boolean;
  created_at: string;
  balance_xrp?: string;
}

export interface Payment {
  id: number;
  tx_hash: string;
  sender: string;
  destination: string;
  amount: string;
  currency: string;
  status: string;
  engine_result: string;
  created_at: string;
}

export type InvoiceStatus = "draft" | "financed" | "settled" | "cancelled";

export interface Invoice {
  id: number;
  reference: string;
  debtor_name: string;
  creditor_name: string;
  amount: string;
  currency: string;
  status: InvoiceStatus;
  due_date: string | null;
  creditor_address: string;
  advance_rate: string;
  financed_amount: string | null;
  financing_tx_hash: string;
  settlement_tx_hash: string;
  created_at: string;
}

export interface FinanceResult {
  invoice: Invoice;
  advance_amount: string;
  currency: string;
  tx_hash: string;
  explorer_url: string;
  vault_address: string;
  supplier_address: string;
  supplier_balance_usd: string;
  network: string;
  ledger_index: number | null;
  validated: boolean;
  engine_result: string;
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

const emptyPost = { method: "POST", body: JSON.stringify({}) } satisfies RequestInit;

export const api = {
  health: () => request<Health>("/health/"),
  xrplStatus: () => request<XrplStatus>("/xrpl/status/"),
  listWallets: () => request<Wallet[]>("/xrpl/wallets/"),
  createWallet: (label: string) =>
    request<Wallet>("/xrpl/wallets/", {
      method: "POST",
      body: JSON.stringify({ label }),
    }),
  accountBalance: (address: string) =>
    request<{ address: string; funded: boolean; balance_xrp: string }>(
      `/xrpl/accounts/${address}/`,
    ),
  sendPayment: (body: { source_address: string; destination: string; amount_xrp: string }) =>
    request<Payment>("/xrpl/payments/", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listInvoices: () => request<Invoice[]>("/invoices/"),
  financeInvoice: async (id: number): Promise<FinanceResult> => {
    const res = await fetch(`${API_BASE}/invoices/${id}/finance/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    const data = (await res.json().catch(() => null)) as
      | FinanceResult
      | { detail?: string }
      | null;
    if (!res.ok) {
      const detail =
        data && "detail" in data && data.detail
          ? data.detail
          : `${res.status} ${res.statusText}`;
      throw new Error(detail);
    }
    return data as FinanceResult;
  },

  // Risk engine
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
};
