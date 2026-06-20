// Derivation layer — turns the flat /invoices/ + /risk/assessments/ feeds into
// tenant (exporter / creditor) and buyer (debtor) roll-ups. Pure + deterministic:
// every figure here is computed from real ledger-backed records, no mock data.

import type { ApiInvoice, RiskAssessmentRow } from "../data/api";

export const n = (x: string | number | null | undefined): number => {
  const v = typeof x === "number" ? x : parseFloat(x ?? "");
  return Number.isFinite(v) ? v : 0;
};

/** Statuses that mean capital was advanced at some point. */
const EVER_FINANCED = new Set(["financed", "settled"]);

/** When the advance was released. Explicit stamp, else a safe proxy, else null. */
export function advancedAt(inv: ApiInvoice): string | null {
  if (inv.financed_at) return inv.financed_at;
  // Only trust updated_at as the finance time while the row is still "financed"
  // (once settled, updated_at reflects the repayment, not the advance).
  return inv.status === "financed" ? inv.updated_at ?? null : null;
}

/** When the buyer repaid (we got our money back). */
export function paidAt(inv: ApiInvoice): string | null {
  if (inv.settled_at) return inv.settled_at;
  return inv.status === "settled" ? inv.updated_at ?? null : null;
}

const MS_DAY = 86_400_000;

export interface EntityStats {
  count: number;
  draft: number;
  financed: number; // live advances, awaiting repayment
  settled: number; // repaid
  cancelled: number;
  faceTotal: number; // Σ face value, all invoices
  advancedTotal: number; // Σ principal ever advanced
  outstanding: number; // Σ principal currently live (status === financed)
  liveFace: number; // Σ face value of open receivables (status === financed) — what the obligor owes us
  settledFace: number; // Σ face of repaid invoices
  avgAdvanceRate: number; // face-weighted over ever-financed
  firstAt: string | null;
  lastAt: string | null;
  cadenceDays: number | null; // avg days between submissions
  advancesPerMonth: number | null; // financing requests / month over the active span
}

export function summarize(invoices: ApiInvoice[]): EntityStats {
  const by = (s: string) => invoices.filter((i) => i.status === s);
  const financedRows = invoices.filter((i) => EVER_FINANCED.has(i.status));

  let advWeight = 0;
  let advFace = 0;
  for (const i of financedRows) {
    const face = n(i.amount);
    advWeight += n(i.advance_rate) * face;
    advFace += face;
  }

  const subs = invoices
    .map((i) => i.created_at)
    .filter(Boolean)
    .map((d) => new Date(d).getTime())
    .sort((a, b) => a - b);

  let cadenceDays: number | null = null;
  if (subs.length >= 2) {
    const span = subs[subs.length - 1] - subs[0];
    cadenceDays = span / (subs.length - 1) / MS_DAY;
  }

  let advancesPerMonth: number | null = null;
  if (financedRows.length >= 1 && subs.length >= 2) {
    const months = Math.max((subs[subs.length - 1] - subs[0]) / MS_DAY / 30.44, 0.5);
    advancesPerMonth = financedRows.length / months;
  }

  return {
    count: invoices.length,
    draft: by("draft").length,
    financed: by("financed").length,
    settled: by("settled").length,
    cancelled: by("cancelled").length,
    faceTotal: invoices.reduce((s, i) => s + n(i.amount), 0),
    advancedTotal: financedRows.reduce((s, i) => s + n(i.financed_amount), 0),
    outstanding: by("financed").reduce((s, i) => s + n(i.financed_amount), 0),
    liveFace: by("financed").reduce((s, i) => s + n(i.amount), 0),
    settledFace: by("settled").reduce((s, i) => s + n(i.amount), 0),
    avgAdvanceRate: advFace > 0 ? advWeight / advFace : 0,
    firstAt: subs.length ? new Date(subs[0]).toISOString() : null,
    lastAt: subs.length ? new Date(subs[subs.length - 1]).toISOString() : null,
    cadenceDays,
    advancesPerMonth,
  };
}

// --------------------------------------------------------------------------- //
// Grouping                                                                    //
// --------------------------------------------------------------------------- //
export interface EntityRow {
  name: string;
  country: string;
  address?: string; // exporter wallet (tenant only)
  invoices: ApiInvoice[];
  stats: EntityStats;
  counterparties: string[]; // buyers (for a tenant) or exporters (for a buyer)
}

function buildRows(
  invoices: ApiInvoice[],
  keyOf: (i: ApiInvoice) => string,
  countryOf: (i: ApiInvoice) => string,
  counterpartyOf: (i: ApiInvoice) => string,
  addressOf?: (i: ApiInvoice) => string | undefined,
): EntityRow[] {
  const groups = new Map<string, ApiInvoice[]>();
  for (const i of invoices) {
    const k = keyOf(i);
    if (!k) continue;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(i);
  }
  return [...groups.entries()]
    .map(([name, rows]) => ({
      name,
      country: countryOf(rows[0]),
      address: addressOf ? addressOf(rows.find((r) => addressOf(r)) ?? rows[0]) : undefined,
      invoices: rows,
      stats: summarize(rows),
      counterparties: [...new Set(rows.map(counterpartyOf))].sort(),
    }))
    .sort((a, b) => b.stats.outstanding - a.stats.outstanding || b.stats.faceTotal - a.stats.faceTotal);
}

export const tenantsFrom = (invoices: ApiInvoice[]): EntityRow[] =>
  buildRows(
    invoices,
    (i) => i.creditor_name,
    (i) => i.creditor_country,
    (i) => i.debtor_name,
    (i) => i.creditor_address,
  );

export const buyersFrom = (invoices: ApiInvoice[]): EntityRow[] =>
  buildRows(
    invoices,
    (i) => i.debtor_name,
    (i) => i.debtor_country,
    (i) => i.creditor_name,
  );

export function tenantRow(invoices: ApiInvoice[], name: string): EntityRow | null {
  return tenantsFrom(invoices).find((t) => t.name === name) ?? null;
}
export function buyerRow(invoices: ApiInvoice[], name: string): EntityRow | null {
  return buyersFrom(invoices).find((b) => b.name === name) ?? null;
}

// --------------------------------------------------------------------------- //
// Risk aggregation                                                            //
// --------------------------------------------------------------------------- //
export function bandFromScore(score: number): string {
  if (score >= 85) return "A";
  if (score >= 75) return "B";
  if (score >= 65) return "C";
  if (score >= 55) return "D";
  if (score >= 45) return "E";
  return "F";
}

export interface RiskAgg {
  assessed: number;
  avgScore: number; // face-weighted
  band: string;
  avgPd: number; // face-weighted default probability
  decisionMix: { APPROVE: number; REVIEW: number; DECLINE: number };
  buyerLayerAvg: number | null; // avg buyer-credit factor score
  worst: RiskAssessmentRow | null;
}

/** Aggregate a set of assessments, face-weighting score/PD by invoice amount. */
export function aggregateRisk(
  rows: RiskAssessmentRow[],
  faceById: Map<number, number>,
): RiskAgg {
  const mix = { APPROVE: 0, REVIEW: 0, DECLINE: 0 };
  let wScore = 0;
  let wPd = 0;
  let wFace = 0;
  let buyerSum = 0;
  let buyerCount = 0;
  let worst: RiskAssessmentRow | null = null;

  for (const r of rows) {
    const face = faceById.get(r.invoice) ?? 1;
    wScore += n(r.score) * face;
    wPd += n(r.default_probability) * face;
    wFace += face;
    if (r.decision in mix) mix[r.decision] += 1;
    const buyer = r.breakdown?.find((f) => f.key.includes("buyer"));
    if (buyer) {
      buyerSum += buyer.score;
      buyerCount += 1;
    }
    if (!worst || n(r.score) < n(worst.score)) worst = r;
  }

  const avgScore = wFace > 0 ? wScore / wFace : 0;
  return {
    assessed: rows.length,
    avgScore,
    band: bandFromScore(avgScore),
    avgPd: wFace > 0 ? wPd / wFace : 0,
    decisionMix: mix,
    buyerLayerAvg: buyerCount > 0 ? buyerSum / buyerCount : null,
    worst,
  };
}

/** Status → tone for pills/dots, shared across the detail pages. */
export const statusTone: Record<string, "mint" | "blue" | "amber" | "coral" | "muted"> = {
  settled: "mint",
  financed: "blue",
  draft: "amber",
  cancelled: "coral",
};
export const statusLabel: Record<string, string> = {
  draft: "Submitted",
  financed: "Advanced",
  settled: "Repaid",
  cancelled: "Cancelled",
};
