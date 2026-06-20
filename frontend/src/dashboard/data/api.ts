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
  creditor_country: string;
  amount: string;
  currency: string;
  status: "draft" | "financed" | "settled" | "cancelled";
  due_date: string | null;
  advance_rate: string;
  payout_currency: string;
  financed_amount: string | null;
  payout_amount: string | null;
  financing_tx_hash: string;
  settlement_tx_hash: string;
  created_at: string;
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

export function listInvoices(): Promise<ApiInvoice[]> {
  return req<ApiInvoice[]>("/invoices/");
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
export interface UnderwriteResult {
  decision: "APPROVE" | "REVIEW" | "DECLINE";
  fundable: boolean;
  advance_rate: number;
  expected_loss: number;
  priced_spread: number;
  requires_insurance: boolean;
  score: number;
  reasons: string[];
  verification: { approved: boolean; reasons: string[]; signals: Record<string, unknown> };
}

export function underwrite(invoiceId: number): Promise<UnderwriteResult> {
  return req<UnderwriteResult>(`/underwrite/invoices/${invoiceId}/`, { method: "POST" });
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
