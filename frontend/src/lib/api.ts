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
};
