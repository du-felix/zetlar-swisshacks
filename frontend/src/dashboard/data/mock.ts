// MOCK data layer — clearly marked. Implements the typed interface in types.ts.
// Multi-tenant: every Invoice/BankTxn carries a tenantId; getters filter by it so a
// tenant can only ever read its own rows. Swap for apps/risk + apps/verification later.
// SAT/RUG/credit/IBAN feeds are deterministic mocks (no live endpoints invented).

import type {
  BankTxn,
  CapitalData,
  Integration,
  Invoice,
  OnChainStep,
  Overview,
  PortfolioData,
  SettlementEvent,
  Stage,
  Tenant,
  VerificationSignal,
} from "./types";

function hash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let out = "";
  for (let i = 0; i < 64; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    out += "0123456789ABCDEF"[(h >>> (i % 24)) & 15];
  }
  return out;
}

function daysFromNow(d: number): string {
  const base = Date.UTC(2026, 5, 20); // fixed "today" so the demo is stable
  return new Date(base + d * 86400000).toISOString();
}

// --------------------------------------------------------------------------- //
// Tenants                                                                     //
// --------------------------------------------------------------------------- //
export const TENANTS: Tenant[] = [
  {
    id: "t-acero", name: "Aceros de Monterrey", city: "Monterrey, NL", rfc: "AME010315AB1",
    sector: "Auto parts", tenureMonths: 7, availableBalance: 218_400, inTransit: 142_500,
    ibans: [
      { label: "Operating · USD", iban: "MX82 0021 8000 0182 4471 09", currency: "USD" },
      { label: "Peso payouts · MXN", iban: "MX19 0125 0000 0319 8842 55", currency: "MXN" },
    ],
    connectedApps: ["contpaqi", "sat", "amina"], status: "active", exposure: 336_200,
  },
  {
    id: "t-arnes", name: "Arneses Eléctricos del Bajío", city: "León, GTO", rfc: "AEB180922KK4",
    sector: "Auto parts", tenureMonths: 11, availableBalance: 96_120, inTransit: 138_285,
    ibans: [{ label: "Operating · USD", iban: "MX44 0021 8000 0144 9920 33", currency: "USD" }],
    connectedApps: ["facturama", "sat"], status: "active", exposure: 264_300,
  },
  {
    id: "t-sensor", name: "Sensores Tijuana", city: "Tijuana, BC", rfc: "STI200511QX8",
    sector: "Electronics", tenureMonths: 5, availableBalance: 41_700, inTransit: 85_554,
    ibans: [{ label: "Operating · USD", iban: "MX70 0021 8000 0170 1183 21", currency: "USD" }],
    connectedApps: ["aspel"], status: "onboarding", exposure: 88_200,
  },
  {
    id: "t-saltillo", name: "Componentes Automotrices Saltillo", city: "Saltillo, COAH", rfc: "CAS990204RT2",
    sector: "Auto parts", tenureMonths: 26, availableBalance: 372_900, inTransit: 0,
    ibans: [
      { label: "Operating · USD", iban: "MX08 0021 8000 0108 5567 44", currency: "USD" },
      { label: "Peso payouts · MXN", iban: "MX55 0125 0000 0455 1290 77", currency: "MXN" },
    ],
    connectedApps: ["quickbooks", "sat", "amina"], status: "active", exposure: 263_400,
  },
];

export function getTenants(): Tenant[] {
  return TENANTS;
}
export function getTenant(id: string | undefined): Tenant | undefined {
  return TENANTS.find((t) => t.id === id);
}

// --------------------------------------------------------------------------- //
// Invoices (15 across the 4 tenants)                                          //
// --------------------------------------------------------------------------- //
interface Seed {
  ref: string;
  tenantId: string;
  buyer: string;
  rating: string;
  buyerScore: number;
  amount: number;
  stage: Stage;
  insured: boolean;
  insurer?: string | null;
}

const SEEDS: Seed[] = [
  // Aceros de Monterrey
  { ref: "INV-2026-0188", tenantId: "t-acero", buyer: "Caterpillar Inc", rating: "A", buyerScore: 91, amount: 194000, stage: "advanced", insured: true, insurer: "Allianz Trade" },
  { ref: "INV-2026-0205", tenantId: "t-acero", buyer: "Cummins", rating: "A", buyerScore: 88, amount: 142200, stage: "maturing", insured: true, insurer: "Coface" },
  { ref: "INV-2026-0219", tenantId: "t-acero", buyer: "John Deere", rating: "A", buyerScore: 90, amount: 96750, stage: "approved", insured: true, insurer: "Allianz Trade" },
  { ref: "INV-2026-0231", tenantId: "t-acero", buyer: "Ford Motor Co", rating: "BBB-", buyerScore: 72, amount: 41800, stage: "submitted", insured: false, insurer: null },
  { ref: "INV-2026-0140", tenantId: "t-acero", buyer: "General Motors", rating: "A-", buyerScore: 85, amount: 158300, stage: "repaid", insured: true, insurer: "Atradius" },
  // Arneses Eléctricos del Bajío
  { ref: "INV-2026-0191", tenantId: "t-arnes", buyer: "Lear Corporation", rating: "BBB", buyerScore: 78, amount: 142500, stage: "advanced", insured: true, insurer: "Coface" },
  { ref: "INV-2026-0210", tenantId: "t-arnes", buyer: "BorgWarner", rating: "BBB", buyerScore: 74, amount: 121800, stage: "maturing", insured: true, insurer: "Atradius" },
  { ref: "INV-2026-0225", tenantId: "t-arnes", buyer: "Stanley Black & Decker", rating: "BBB", buyerScore: 76, amount: 54200, stage: "verifying", insured: true, insurer: "Atradius" },
  { ref: "INV-2026-0233", tenantId: "t-arnes", buyer: "Aptiv PLC", rating: "BBB+", buyerScore: 81, amount: 73600, stage: "buyer_confirmed", insured: false, insurer: null },
  // Sensores Tijuana
  { ref: "INV-2026-0204", tenantId: "t-sensor", buyer: "Honeywell", rating: "A", buyerScore: 89, amount: 88200, stage: "advanced", insured: false, insurer: null },
  { ref: "INV-2026-0226", tenantId: "t-sensor", buyer: "Whirlpool", rating: "BBB+", buyerScore: 80, amount: 64500, stage: "verifying", insured: true, insurer: "Coface" },
  { ref: "INV-2026-0238", tenantId: "t-sensor", buyer: "TE Connectivity", rating: "A-", buyerScore: 84, amount: 47900, stage: "submitted", insured: false, insurer: null },
  // Componentes Automotrices Saltillo
  { ref: "INV-2026-0177", tenantId: "t-saltillo", buyer: "General Motors", rating: "A-", buyerScore: 85, amount: 263400, stage: "repaid", insured: true, insurer: "Allianz Trade" },
  { ref: "INV-2026-0222", tenantId: "t-saltillo", buyer: "Tesla Inc", rating: "BBB", buyerScore: 77, amount: 178300, stage: "approved", insured: true, insurer: "Coface" },
  { ref: "INV-2026-0166", tenantId: "t-saltillo", buyer: "Discount Imports LLC", rating: "B", buyerScore: 48, amount: 73400, stage: "disputed", insured: false, insurer: null },
];

const SIGNAL_DEFS: { key: VerificationSignal["key"]; label: string; result: string; source: string }[] = [
  { key: "cfdi", label: "CFDI status", result: "Vigente", source: "SAT ConsultaCFDI" },
  { key: "efos", label: "EFOS check", result: "Not listed", source: "SAT art. 69-B" },
  { key: "rug", label: "RUG unpledged", result: "No prior lien", source: "RUG registry" },
  { key: "buyer", label: "Buyer-confirmed", result: "Approved for pay", source: "Buyer AP portal" },
];

function buildSignals(stage: Stage): VerificationSignal[] {
  const cleared: Record<Stage, number> = {
    submitted: 0, verifying: 2, buyer_confirmed: 4, approved: 4,
    advanced: 4, maturing: 4, repaid: 4, disputed: 4,
  };
  const n = cleared[stage];
  return SIGNAL_DEFS.map((d, i) => {
    if (stage === "disputed" && d.key === "cfdi") {
      return { ...d, result: "Cancelado", status: "fail" as const, at: daysFromNow(-2) };
    }
    const status: VerificationSignal["status"] = i < n ? "pass" : "pending";
    return { ...d, status, at: i < n ? daysFromNow(-3 + i) : null };
  });
}

function buildOnchain(s: Seed, exporter: string): OnChainStep[] {
  const adv = Math.round(s.amount * 0.97);
  const reached = (st: Stage[]) => st.includes(s.stage);
  const tx = (k: string, on: boolean) => (on ? hash(s.ref + k) : null);
  const r1 = reached(["approved", "advanced", "maturing", "repaid"]);
  const r2 = reached(["advanced", "maturing", "repaid"]);
  const r3 = reached(["maturing", "repaid"]);
  const r4 = reached(["repaid"]);
  return [
    { key: "token", label: "Invoice tokenized", asset: "INVOICE-NFT", amount: null, human: `${s.ref} minted as a receivable token`, machine: `NFTokenMint · ${s.ref}`, done: r1, txHash: tx("token", r1), at: r1 ? daysFromNow(-2) : null },
    { key: "advance", label: "Advance released", asset: "RLUSD", amount: adv, human: `$${adv.toLocaleString()} advanced to ${exporter}`, machine: `VaultWithdraw · ${adv.toLocaleString()} RLUSD`, done: r2, txHash: tx("advance", r2), at: r2 ? daysFromNow(-2) : null },
    { key: "escrow", label: "Repayment escrowed", asset: "RLUSD", amount: s.amount, human: `${s.buyer} obligation escrowed to maturity`, machine: `EscrowCreate · ${s.amount.toLocaleString()} RLUSD`, done: r3, txHash: tx("escrow", r3), at: r3 ? daysFromNow(-1) : null },
    { key: "repay", label: "Repaid at maturity", asset: "RLUSD", amount: s.amount, human: `${s.buyer} settled $${s.amount.toLocaleString()}`, machine: `EscrowFinish · ${s.amount.toLocaleString()} RLUSD`, done: r4, txHash: tx("repay", r4), at: r4 ? daysFromNow(1) : null },
  ];
}

function buildInvoice(s: Seed): Invoice {
  const tenant = TENANTS.find((t) => t.id === s.tenantId)!;
  const buyerLayer = s.buyerScore;
  const fraudLayer = s.stage === "disputed" ? 38 : 92 - (tenant.tenureMonths < 6 ? 6 : 0);
  const exporterLayer = Math.max(45, Math.min(100, tenant.tenureMonths * 4 + 38));
  const score = Math.round(0.7 * buyerLayer + 0.18 * fraudLayer + 0.12 * exporterLayer);
  const decision: Invoice["decision"] =
    s.stage === "disputed" ? "DECLINE" : score >= 70 ? "APPROVE" : score >= 55 ? "REVIEW" : "DECLINE";
  const advanceRate = decision === "APPROVE" ? (s.insured ? 0.97 : 0.92) : 0;
  const pd = Math.max(0.002, ((100 - buyerLayer) / 100) * 0.08);
  const lgd = s.insured ? 0.55 * 0.1 : 0.55;
  const expectedLoss = Math.round(pd * lgd * s.amount * advanceRate);
  const fee = 0.03 * s.amount;
  const funding = s.amount * advanceRate * 0.1 * (60 / 365);
  const ins = s.insured ? s.amount * advanceRate * 0.006 * (60 / 365) : 0;
  const net = fee - funding - ins - expectedLoss;
  const spread = advanceRate > 0 ? (net / (s.amount * advanceRate)) * (365 / 60) : 0;

  return {
    id: s.ref.toLowerCase().replace(/[^a-z0-9]/g, "-"),
    tenantId: s.tenantId,
    ref: s.ref,
    exporter: tenant.name,
    exporterCity: tenant.city,
    exporterTenureMonths: tenant.tenureMonths,
    buyer: s.buyer,
    buyerRating: s.rating,
    buyerCreditScore: s.buyerScore,
    buyerConfirmed: ["buyer_confirmed", "approved", "advanced", "maturing", "repaid"].includes(s.stage),
    sector: tenant.sector,
    amount: s.amount,
    termDays: 60,
    discountPct: 3,
    advanceRate,
    stage: s.stage,
    issuedAt: daysFromNow(-5),
    dueDate: daysFromNow(55),
    riskScore: score,
    decision,
    limit: Math.round((25000 + (score - 55) * 9000) / 1000) * 1000,
    pricedSpread: Number((spread * 100).toFixed(1)),
    expectedLoss,
    insured: s.insured,
    insurer: s.insurer ?? null,
    breakdown: { buyer: buyerLayer, invoice: fraudLayer, exporter: exporterLayer },
    verification: buildSignals(s.stage),
    onchain: buildOnchain(s, tenant.name),
  };
}

const INVOICES: Invoice[] = SEEDS.map(buildInvoice);

/** Tenant-scoped: pass a tenantId to get only that tenant's receivables. */
export function getInvoices(tenantId?: string): Invoice[] {
  return tenantId ? INVOICES.filter((i) => i.tenantId === tenantId) : INVOICES;
}
export function getInvoice(id: string, tenantId?: string): Invoice | undefined {
  const inv = INVOICES.find((i) => i.id === id);
  if (inv && tenantId && inv.tenantId !== tenantId) return undefined; // isolation guard
  return inv;
}

// --------------------------------------------------------------------------- //
// Integrations registry                                                       //
// --------------------------------------------------------------------------- //
export const INTEGRATIONS: Integration[] = [
  { id: "amina", name: "AMINA Bank", category: "Rails & banking", blurb: "Virtual IBANs, custody & the fiat/EUR-USD layer", status: "sandbox", lastSync: daysFromNow(0), tenantConnectable: false },
  { id: "ripple", name: "Ripple · RLUSD", category: "Rails & banking", blurb: "USD stablecoin settlement on the XRPL Permissioned DEX", status: "connected", lastSync: daysFromNow(0), tenantConnectable: false },
  { id: "bitso", name: "Bitso · MXNB", category: "Rails & banking", blurb: "Peso stablecoin on/off-ramp for MXN payouts", status: "sandbox", lastSync: daysFromNow(0), tenantConnectable: false },
  { id: "sat", name: "SAT · CFDI", category: "Verification", blurb: "Live CFDI status (Vigente/Cancelado) & EFOS blacklist", status: "connected", lastSync: daysFromNow(0), tenantConnectable: true },
  { id: "rug", name: "RUG registry", category: "Verification", blurb: "Movable-collateral lien search — anti double-financing", status: "sandbox", lastSync: daysFromNow(-1), tenantConnectable: false },
  { id: "contpaqi", name: "CONTPAQi", category: "Accounting & e-invoicing", blurb: "Pull issued CFDIs automatically from your accounting", status: "connected", lastSync: daysFromNow(0), tenantConnectable: true },
  { id: "aspel", name: "Aspel SAE", category: "Accounting & e-invoicing", blurb: "Sync receivables from Aspel", status: "available", lastSync: null, tenantConnectable: true },
  { id: "facturama", name: "Facturama (PAC)", category: "Accounting & e-invoicing", blurb: "Authorized PAC — CFDI issuance & Complemento de Pago", status: "connected", lastSync: daysFromNow(0), tenantConnectable: true },
  { id: "quickbooks", name: "QuickBooks MX", category: "Accounting & e-invoicing", blurb: "Import invoices from QuickBooks Mexico", status: "available", lastSync: null, tenantConnectable: true },
  { id: "allianz", name: "Allianz Trade", category: "Insurance", blurb: "Trade-credit cover on the US buyer's default risk", status: "sandbox", lastSync: daysFromNow(-2), tenantConnectable: false },
];

export function getIntegrations(): Integration[] {
  return INTEGRATIONS;
}

// --------------------------------------------------------------------------- //
// Bank transactions (tenant Payments/Activity view)                           //
// --------------------------------------------------------------------------- //
function buildTxns(): BankTxn[] {
  const out: BankTxn[] = [];
  INVOICES.forEach((i) => {
    if (["advanced", "maturing", "repaid"].includes(i.stage)) {
      out.push({ id: i.id + "-adv", tenantId: i.tenantId, date: daysFromNow(-2), description: `Early payment · ${i.ref}`, counterparty: "zetlar advance", kind: "advance", amount: Math.round(i.amount * i.advanceRate), currency: "USD", status: "completed" });
      out.push({ id: i.id + "-fee", tenantId: i.tenantId, date: daysFromNow(-2), description: `Financing fee · ${i.ref}`, counterparty: "zetlar", kind: "fee", amount: -Math.round(i.amount * i.discountPct / 100), currency: "USD", status: "completed" });
    }
    if (i.stage === "repaid") {
      out.push({ id: i.id + "-buyer", tenantId: i.tenantId, date: daysFromNow(1), description: `Buyer settled · ${i.buyer}`, counterparty: i.buyer, kind: "buyer_payment", amount: i.amount, currency: "USD", status: "completed" });
    }
    if (i.stage === "maturing") {
      out.push({ id: i.id + "-pend", tenantId: i.tenantId, date: daysFromNow(5), description: `Incoming · ${i.buyer}`, counterparty: i.buyer, kind: "buyer_payment", amount: i.amount, currency: "USD", status: "pending" });
    }
  });
  return out;
}
const TXNS = buildTxns();

export function getTxns(tenantId: string): BankTxn[] {
  return TXNS.filter((t) => t.tenantId === tenantId).sort((a, b) => (a.date < b.date ? 1 : -1));
}

// --------------------------------------------------------------------------- //
// Platform rollups (super-admin)                                              //
// --------------------------------------------------------------------------- //
export function getOverview(): Overview {
  const live = INVOICES.filter((i) => ["advanced", "maturing"].includes(i.stage));
  const deployed = live.reduce((s, i) => s + Math.round(i.amount * i.advanceRate), 0);
  const outstanding = live.reduce((s, i) => s + i.amount, 0);
  const repaid = INVOICES.filter((i) => i.stage === "repaid").reduce((s, i) => s + i.amount, 0);
  return {
    capitalDeployed: deployed, facility: 4_000_000, vaultHeadroom: 4_000_000 - deployed,
    weightedYield: 11.4, expectedLoss: INVOICES.reduce((s, i) => s + i.expectedLoss, 0),
    liveAdvances: live.length, outstanding, repaidThisMonth: repaid + 412_000,
    recyclingPerYear: 6.1, avgTimeToCashMins: 7,
    deployedSeries: [
      { label: "Jan", value: 1.2 }, { label: "Feb", value: 1.6 }, { label: "Mar", value: 2.1 },
      { label: "Apr", value: 2.0 }, { label: "May", value: 2.7 }, { label: "Jun", value: deployed / 1_000_000 },
    ],
  };
}

export function getPortfolio(): PortfolioData {
  return {
    byBuyer: [
      { name: "General Motors", pct: 0.18, amount: 421700, cap: 0.2 },
      { name: "Caterpillar Inc", pct: 0.13, amount: 194000, cap: 0.2 },
      { name: "Tesla Inc", pct: 0.105, amount: 178300, cap: 0.2 },
      { name: "Cummins", pct: 0.092, amount: 142200, cap: 0.2 },
      { name: "Lear Corporation", pct: 0.08, amount: 142500, cap: 0.2 },
    ],
    byExporter: TENANTS.map((t) => ({
      name: t.name.replace("Componentes Automotrices ", "").replace("Arneses Eléctricos del ", "Arneses "),
      pct: t.exposure / 952300, amount: t.exposure, cap: 0.4,
    })),
    bySector: [
      { name: "Auto parts", pct: 0.74, amount: 1110000, cap: 0.8 },
      { name: "Electronics", pct: 0.16, amount: 200600, cap: 0.4 },
      { name: "Industrial", pct: 0.1, amount: 142200, cap: 0.4 },
    ],
    insuredPct: 0.71, reserveCoverage: 2.4,
    expectedLossCurve: Array.from({ length: 13 }, (_, d) => ({ day: d * 5, cumulative: Number((1 - Math.exp(-d / 4)).toFixed(3)) })),
  };
}

export function getCapital(): CapitalData {
  return {
    facility: 4_000_000, vaultDeployed: 2_700_000, vaultHeadroom: 1_300_000,
    costOfCapital: 8.5, grossYield: 19.9, netSpread: 11.4,
    lenders: [
      { name: "AMINA Bank (senior facility)", committed: 2_500_000, deployed: 1_800_000, apy: 9.2 },
      { name: "Bajío Capital Partners", committed: 900_000, deployed: 620_000, apy: 12.8 },
      { name: "Nearshore Yield SPV", committed: 600_000, deployed: 280_000, apy: 13.5 },
    ],
    utilization: [
      { label: "W1", value: 0.52 }, { label: "W2", value: 0.58 }, { label: "W3", value: 0.61 },
      { label: "W4", value: 0.55 }, { label: "W5", value: 0.64 }, { label: "W6", value: 0.68 }, { label: "W7", value: 0.675 },
    ],
  };
}

export function getSettlementFeed(): SettlementEvent[] {
  return [
    { id: "s1", asset: "RLUSD", amount: 188180, from: "vault", to: "Aceros de Monterrey", kind: "advance", secondsAgo: 12, txHash: hash("feed1"), ledgerIndex: 4_512_877 },
    { id: "s2", asset: "MXNB", amount: 3284500, from: "AMM", to: "Sensores Tijuana", kind: "fx", secondsAgo: 48, txHash: hash("feed2"), ledgerIndex: 4_512_868 },
    { id: "s3", asset: "RLUSD", amount: 263400, from: "General Motors", to: "vault", kind: "repayment", secondsAgo: 96, txHash: hash("feed3"), ledgerIndex: 4_512_855 },
    { id: "s4", asset: "RLUSD", amount: 138285, from: "vault", to: "Arneses del Bajío", kind: "advance", secondsAgo: 173, txHash: hash("feed4"), ledgerIndex: 4_512_834 },
    { id: "s5", asset: "MXNB", amount: 1492000, from: "AMM", to: "Componentes Saltillo", kind: "fx", secondsAgo: 240, txHash: hash("feed5"), ledgerIndex: 4_512_816 },
  ];
}
