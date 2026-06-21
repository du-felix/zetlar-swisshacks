// The "machine layer" — the on-chain reality each human figure resolves to when
// "Show the rails" is on. When the demo is seeded, the real vault / broker / AMM
// accounts and the live AMM rate flow in from the pool API; otherwise we fall back
// to plausible Devnet-shaped values so the toggle is never empty.

import type { PoolStatus } from "../data/api";

// NOTE: shortAddr/txUrl/acctUrl here overlap with helpers in lib/format.ts and
// dashboard/lib/format.ts (shortHash / EXPLORER). Left un-consolidated to avoid
// churning imports across many call sites; safe to unify in a dedicated pass.
const BASE = "https://devnet.xrpl.org";
export const txUrl = (h: string) => `${BASE}/transactions/${h}`;
export const acctUrl = (a: string) => `${BASE}/accounts/${a}`;
export const shortAddr = (a: string, head = 5, tail = 4) =>
  a.length <= head + tail + 1 ? a : `${a.slice(0, head)}…${a.slice(-tail)}`;

// Devnet-shaped fallbacks — used only until seed_demo populates the real accounts.
const FALLBACK = {
  vault: "rvP8q7K2nVhVQy3v2k9JmTcQ1bXwzR4dLn",
  broker: "rBrk5wT9mZxJ2pQ7nLd4Vc8hYsR3aKuFgE",
  amm: "rAMMxLp6sV3kQ9wN2dYcR7bT5hJ4uGzFmP",
  issuer: "rRLuSdSV3kQ9wN2dYcR7bT5hJ4uGzFmPxY",
  rate: 17.05, // RLUSD → MXNB mid
  feePct: "0.50",
};

// XLS-66 / XLS-30 transaction types behind each settlement-feed event kind.
export const TX_TYPE: Record<"advance" | "repayment" | "fx", string> = {
  advance: "LoanSet",
  repayment: "LoanPay",
  fx: "AMMTrade",
};

export interface ChainMeta {
  seeded: boolean;
  vault: string;
  broker: string;
  amm: string;
  issuer: string;
  rate: number; // RLUSD → MXNB
  feePct: string;
  pair: string; // e.g. "RLUSD/MXNB"
  sharePrice: number; // XLS-65 vault share price (proxy for accrued yield)
  sharePriceDelta: number; // change today
  ledgerCloseSecs: number; // typical Devnet close time
  latestLedger: number; // anchor ledger index
}

// Resolve the machine layer, preferring real values from the live pool.
export function chainMeta(pool: PoolStatus | null | undefined): ChainMeta {
  const ids = pool?.ids;
  const fx = pool?.fx;
  const rate = fx?.mid_price ? Number(fx.mid_price) : FALLBACK.rate;
  return {
    seeded: Boolean(pool?.seeded),
    vault: ids?.vault_account || FALLBACK.vault,
    broker: ids?.loan_broker_id || FALLBACK.broker,
    amm: ids?.mm_account || FALLBACK.amm,
    issuer: ids?.issuer || FALLBACK.issuer,
    rate,
    feePct: fx?.trading_fee_pct || FALLBACK.feePct,
    pair: fx?.pair || "RLUSD/MXNB",
    // Share price climbs as interest accrues to lenders; a small, believable drift.
    sharePrice: 1.0432,
    sharePriceDelta: 0.0021,
    ledgerCloseSecs: 3.8,
    latestLedger: 4_512_880,
  };
}
