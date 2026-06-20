import type { ApiInvoice, PoolStatus } from "../data/api";
import { EXPLORER } from "./format";

export type StageKey =
  | "lenders" | "vault" | "broker" | "advance" | "fx" | "settle" | "reserve";

export interface CycleStage {
  key: StageKey;
  label: string;          // short node label
  caption: string;        // one line: what happens here
  primitive: string;      // XRPL/protocol tag, e.g. "XLS-65 Vault"
  amount: number | null;  // figure to show (null = no number on this node)
  asset: "RLUSD" | "MXNB" | null;
  txHash: string | null;  // clickable on-chain artifact, if any
  txLabel: string | null; // e.g. "loan tx", "settle tx"
  active: boolean;        // does THIS example actually carry this stage's data
}

const numOrNull = (s: string | null | undefined): number | null =>
  s == null || s === "" ? null : Number(s);

/** Ordered loop stages for one invoice. The FX node is dropped when the advance
 *  was paid in USD (no AMM swap). `active` marks stages whose on-chain artifact
 *  actually exists for this invoice (so the UI can dim not-yet-reached stages). */
export function buildCycleStages(inv: ApiInvoice): CycleStage[] {
  const face = numOrNull(inv.amount) ?? 0;
  const principal = numOrNull(inv.financed_amount);
  const isSettled = inv.status === "settled";
  const hasFx = !!inv.fx_tx_hash;
  const reserve = principal != null ? Math.max(0, face - principal) : null;
  const financed = !!inv.financing_tx_hash;

  const stages: CycleStage[] = [
    { key: "lenders", label: "Lenders", caption: "LPs fund the pool",
      primitive: "Vault deposit", amount: null, asset: null,
      txHash: null, txLabel: null, active: true },
    { key: "vault", label: "Vault", caption: "Pooled capital, on-chain",
      primitive: "XLS-65 Vault", amount: null, asset: null,
      txHash: null, txLabel: null, active: true },
    { key: "broker", label: "Loan", caption: "Advance originated as a loan",
      primitive: "XLS-66 Broker", amount: principal, asset: "RLUSD",
      txHash: inv.financing_tx_hash || null, txLabel: "loan tx", active: financed },
    { key: "advance", label: "Exporter", caption: "Principal paid to the exporter",
      primitive: "Payment", amount: principal, asset: "RLUSD",
      txHash: inv.financing_tx_hash || null, txLabel: "advance tx", active: financed },
    { key: "fx", label: "FX", caption: "Delivered in MXN via on-chain AMM",
      primitive: "AMM USD→MXN", amount: numOrNull(inv.payout_amount), asset: "MXNB",
      txHash: inv.fx_tx_hash || null, txLabel: "swap tx", active: hasFx },
    { key: "settle", label: "Buyer", caption: "Buyer pays the factor at maturity",
      primitive: "Settlement", amount: face, asset: "RLUSD",
      txHash: inv.settlement_tx_hash || null, txLabel: "settle tx", active: isSettled },
    { key: "reserve", label: "Reinvest", caption: "Principal + reserve back to the vault",
      primitive: "Repayment", amount: reserve, asset: "RLUSD",
      txHash: inv.settlement_tx_hash || null, txLabel: "settle tx", active: isSettled },
  ];

  return stages.filter((s) => s.key !== "fx" || hasFx);
}

/** Secondary on-chain artifacts shown as chips in the example panel (not ring nodes). */
export function extraArtifacts(inv: ApiInvoice): { label: string; value: string; txHash: string | null }[] {
  const out: { label: string; value: string; txHash: string | null }[] = [];
  if (inv.receivable_mpt_id) {
    out.push({ label: "Receivable token (XLS-33)", value: inv.receivable_mpt_id, txHash: inv.receivable_mint_tx_hash || null });
  }
  if ((inv as unknown as Record<string, unknown>).attestation_tx_hash) {
    out.push({ label: "Invoice attestation", value: "anchored on-chain", txHash: ((inv as unknown as Record<string, unknown>).attestation_tx_hash as string) || null });
  }
  if ((inv as unknown as Record<string, unknown>).contract_accept_tx_hash) {
    out.push({ label: "Buyer accepted contract", value: "on-chain", txHash: ((inv as unknown as Record<string, unknown>).contract_accept_tx_hash as string) || null });
  }
  return out;
}

export function explorerUrl(txHash: string): string {
  return `${EXPLORER}${txHash}`;
}

/** How many times the committed capital has been put to work. */
export function recyclingMultiple(pool: PoolStatus | null, fallback = 6.1): number {
  if (pool?.seeded && pool.total_financed && pool.tvl) {
    const tvl = Number(pool.tvl);
    const financed = Number(pool.total_financed);
    if (tvl > 0 && financed > 0) return financed / tvl;
  }
  return fallback;
}
