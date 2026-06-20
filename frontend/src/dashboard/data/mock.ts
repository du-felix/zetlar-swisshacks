// MOCK data layer — clearly marked. Implements the typed interface in types.ts.
// Swap these functions for calls to apps/risk + apps/verification when wiring the
// real API. SAT/RUG/credit feeds are deterministic mocks (no live endpoints invented).

import type {
  CapitalData,
  Invoice,
  OnChainStep,
  Overview,
  PortfolioData,
  SettlementEvent,
  Stage,
  VerificationSignal,
} from "./types";

// Deterministic pseudo-hash so tx links look real but stay stable across renders.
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

interface Seed {
  ref: string;
  exporter: string;
  city: string;
  tenure: number;
  buyer: string;
  rating: string;
  buyerScore: number;
  sector: Invoice["sector"];
  amount: number;
  stage: Stage;
  insured: boolean;
  insurer?: string | null;
}

const SEEDS: Seed[] = [
  { ref: "INV-2026-0188", exporter: "Aceros de Monterrey", city: "Monterrey, NL", tenure: 7, buyer: "Caterpillar Inc", rating: "A", buyerScore: 91, sector: "Auto parts", amount: 194000, stage: "advanced", insured: true, insurer: "Allianz Trade" },
  { ref: "INV-2026-0191", exporter: "Arneses Eléctricos del Bajío", city: "León, GTO", tenure: 11, buyer: "Lear Corporation", rating: "BBB", buyerScore: 78, sector: "Auto parts", amount: 142500, stage: "advanced", insured: true, insurer: "Coface" },
  { ref: "INV-2026-0204", exporter: "Sensores Tijuana", city: "Tijuana, BC", tenure: 5, buyer: "Honeywell", rating: "A", buyerScore: 89, sector: "Electronics", amount: 88200, stage: "advanced", insured: false, insurer: null },
  { ref: "INV-2026-0210", exporter: "Cableados Juárez", city: "Cd. Juárez, CHIH", tenure: 9, buyer: "BorgWarner", rating: "BBB", buyerScore: 74, sector: "Auto parts", amount: 121800, stage: "maturing", insured: true, insurer: "Atradius" },
  { ref: "INV-2026-0177", exporter: "Componentes Automotrices Saltillo", city: "Saltillo, COAH", tenure: 26, buyer: "General Motors", rating: "A-", buyerScore: 85, sector: "Auto parts", amount: 263400, stage: "repaid", insured: true, insurer: "Allianz Trade" },
  { ref: "INV-2026-0219", exporter: "Electrónica Guadalajara", city: "Guadalajara, JAL", tenure: 4, buyer: "Whirlpool", rating: "BBB+", buyerScore: 80, sector: "Appliances", amount: 96750, stage: "approved", insured: true, insurer: "Coface" },
  { ref: "INV-2026-0222", exporter: "Forjas San Luis", city: "San Luis Potosí", tenure: 14, buyer: "Cummins", rating: "A", buyerScore: 88, sector: "Industrial", amount: 178300, stage: "buyer_confirmed", insured: false, insurer: null },
  { ref: "INV-2026-0225", exporter: "Inyección Celaya", city: "Celaya, GTO", tenure: 3, buyer: "Stanley Black & Decker", rating: "BBB", buyerScore: 76, sector: "Industrial", amount: 54200, stage: "verifying", insured: true, insurer: "Atradius" },
  { ref: "INV-2026-0226", exporter: "Estampados Chihuahua", city: "Chihuahua, CHIH", tenure: 6, buyer: "John Deere", rating: "A", buyerScore: 90, sector: "Auto parts", amount: 207600, stage: "verifying", insured: true, insurer: "Allianz Trade" },
  { ref: "INV-2026-0231", exporter: "Plásticos Querétaro", city: "Querétaro, QRO", tenure: 2, buyer: "Ford Motor Co", rating: "BBB-", buyerScore: 72, sector: "Auto parts", amount: 41800, stage: "submitted", insured: false, insurer: null },
  { ref: "INV-2026-0232", exporter: "Maquinaria Bajío", city: "Irapuato, GTO", tenure: 18, buyer: "Caterpillar Inc", rating: "A", buyerScore: 91, sector: "Industrial", amount: 159000, stage: "submitted", insured: true, insurer: "Coface" },
  { ref: "INV-2026-0166", exporter: "Fundiciones del Norte", city: "Monclova, COAH", tenure: 8, buyer: "Discount Imports LLC", rating: "B", buyerScore: 48, sector: "Industrial", amount: 73400, stage: "disputed", insured: false, insurer: null },
];

const SIGNAL_DEFS: { key: VerificationSignal["key"]; label: string; result: string; source: string }[] = [
  { key: "cfdi", label: "CFDI status", result: "Vigente", source: "SAT ConsultaCFDI" },
  { key: "efos", label: "EFOS check", result: "Not listed", source: "SAT art. 69-B" },
  { key: "rug", label: "RUG unpledged", result: "No prior lien", source: "RUG registry" },
  { key: "buyer", label: "Buyer-confirmed", result: "Approved for pay", source: "Buyer AP portal" },
];

function buildSignals(stage: Stage): VerificationSignal[] {
  // How far through verification each stage is.
  const cleared: Record<Stage, number> = {
    submitted: 0,
    verifying: 2,
    buyer_confirmed: 4,
    approved: 4,
    advanced: 4,
    maturing: 4,
    repaid: 4,
    disputed: 4,
  };
  const n = cleared[stage];
  return SIGNAL_DEFS.map((d, i) => {
    if (stage === "disputed" && d.key === "cfdi") {
      return { ...d, result: "Cancelado", status: "fail" as const, at: daysFromNow(-2) };
    }
    const status: VerificationSignal["status"] = i < n ? "pass" : stage === "verifying" ? "pending" : "pending";
    return { ...d, status, at: i < n ? daysFromNow(-3 + i) : null };
  });
}

function buildOnchain(s: Seed): OnChainStep[] {
  const adv = Math.round(s.amount * 0.97);
  const reached = (st: Stage[]) => st.includes(s.stage);
  const txFor = (k: string, on: boolean) => (on ? hash(s.ref + k) : null);
  return [
    {
      key: "token", label: "Invoice tokenized", asset: "INVOICE-NFT", amount: null,
      human: `${s.ref} minted as a receivable token`,
      machine: `NFTokenMint · ${s.ref}`,
      done: reached(["approved", "advanced", "maturing", "repaid"]),
      txHash: txFor("token", reached(["approved", "advanced", "maturing", "repaid"])),
      at: reached(["approved", "advanced", "maturing", "repaid"]) ? daysFromNow(-2) : null,
    },
    {
      key: "advance", label: "Advance released", asset: "RLUSD", amount: adv,
      human: `$${adv.toLocaleString()} advanced to ${s.exporter}`,
      machine: `VaultWithdraw · ${adv.toLocaleString()} RLUSD`,
      done: reached(["advanced", "maturing", "repaid"]),
      txHash: txFor("advance", reached(["advanced", "maturing", "repaid"])),
      at: reached(["advanced", "maturing", "repaid"]) ? daysFromNow(-2) : null,
    },
    {
      key: "escrow", label: "Repayment escrowed", asset: "RLUSD", amount: s.amount,
      human: `${s.buyer} obligation escrowed to maturity`,
      machine: `EscrowCreate · ${s.amount.toLocaleString()} RLUSD`,
      done: reached(["maturing", "repaid"]),
      txHash: txFor("escrow", reached(["maturing", "repaid"])),
      at: reached(["maturing", "repaid"]) ? daysFromNow(-1) : null,
    },
    {
      key: "repay", label: "Repaid at maturity", asset: "RLUSD", amount: s.amount,
      human: `${s.buyer} settled $${s.amount.toLocaleString()}`,
      machine: `EscrowFinish · ${s.amount.toLocaleString()} RLUSD`,
      done: reached(["repaid"]),
      txHash: txFor("repay", reached(["repaid"])),
      at: reached(["repaid"]) ? daysFromNow(1) : null,
    },
  ];
}

function buildInvoice(s: Seed): Invoice {
  const buyerLayer = s.buyerScore;
  const fraudLayer = s.stage === "disputed" ? 38 : 92 - (s.tenure < 6 ? 6 : 0);
  const exporterLayer = Math.max(45, Math.min(100, s.tenure * 4 + 38)); // floored at 45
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
    ref: s.ref,
    exporter: s.exporter,
    exporterCity: s.city,
    exporterTenureMonths: s.tenure,
    buyer: s.buyer,
    buyerRating: s.rating,
    buyerCreditScore: s.buyerScore,
    buyerConfirmed: ["buyer_confirmed", "approved", "advanced", "maturing", "repaid"].includes(s.stage),
    sector: s.sector,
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
    onchain: buildOnchain(s),
  };
}

const INVOICES: Invoice[] = SEEDS.map(buildInvoice);

export function getInvoices(): Invoice[] {
  return INVOICES;
}
export function getInvoice(id: string): Invoice | undefined {
  return INVOICES.find((i) => i.id === id);
}

export function getOverview(): Overview {
  const live = INVOICES.filter((i) => ["advanced", "maturing"].includes(i.stage));
  const deployed = live.reduce((s, i) => s + Math.round(i.amount * i.advanceRate), 0);
  const outstanding = live.reduce((s, i) => s + i.amount, 0);
  const repaid = INVOICES.filter((i) => i.stage === "repaid").reduce((s, i) => s + i.amount, 0);
  return {
    capitalDeployed: deployed,
    facility: 4_000_000,
    vaultHeadroom: 4_000_000 - deployed,
    weightedYield: 11.4,
    expectedLoss: INVOICES.reduce((s, i) => s + i.expectedLoss, 0),
    liveAdvances: live.length,
    outstanding,
    repaidThisMonth: repaid + 412_000,
    recyclingPerYear: 6.1,
    avgTimeToCashMins: 7,
    deployedSeries: [
      { label: "Jan", value: 1.2 }, { label: "Feb", value: 1.6 }, { label: "Mar", value: 2.1 },
      { label: "Apr", value: 2.0 }, { label: "May", value: 2.7 }, { label: "Jun", value: deployed / 1_000_000 },
    ],
  };
}

export function getPortfolio(): PortfolioData {
  const cap = 0;
  void cap;
  return {
    byBuyer: [
      { name: "Caterpillar Inc", pct: 0.18, amount: 353000, cap: 0.2 },
      { name: "General Motors", pct: 0.14, amount: 263400, cap: 0.2 },
      { name: "John Deere", pct: 0.11, amount: 207600, cap: 0.2 },
      { name: "Cummins", pct: 0.095, amount: 178300, cap: 0.2 },
      { name: "Lear Corporation", pct: 0.08, amount: 142500, cap: 0.2 },
    ],
    byExporter: [
      { name: "Componentes Saltillo", pct: 0.14, amount: 263400, cap: 0.15 },
      { name: "Estampados Chihuahua", pct: 0.11, amount: 207600, cap: 0.15 },
      { name: "Aceros de Monterrey", pct: 0.105, amount: 194000, cap: 0.15 },
      { name: "Forjas San Luis", pct: 0.095, amount: 178300, cap: 0.15 },
      { name: "Maquinaria Bajío", pct: 0.085, amount: 159000, cap: 0.15 },
    ],
    bySector: [
      { name: "Auto parts", pct: 0.52, amount: 970000, cap: 0.6 },
      { name: "Industrial", pct: 0.27, amount: 505000, cap: 0.4 },
      { name: "Electronics", pct: 0.12, amount: 224000, cap: 0.3 },
      { name: "Appliances", pct: 0.09, amount: 168000, cap: 0.3 },
    ],
    insuredPct: 0.71,
    reserveCoverage: 2.4,
    expectedLossCurve: Array.from({ length: 13 }, (_, d) => ({
      day: d * 5,
      cumulative: Number((1 - Math.exp(-d / 4)).toFixed(3)),
    })),
  };
}

export function getCapital(): CapitalData {
  return {
    facility: 4_000_000,
    vaultDeployed: 2_700_000,
    vaultHeadroom: 1_300_000,
    costOfCapital: 8.5,
    grossYield: 19.9,
    netSpread: 11.4,
    lenders: [
      { name: "AMINA Bank (senior facility)", committed: 2_500_000, deployed: 1_800_000, apy: 9.2 },
      { name: "Bajío Capital Partners", committed: 900_000, deployed: 620_000, apy: 12.8 },
      { name: "Nearshore Yield SPV", committed: 600_000, deployed: 280_000, apy: 13.5 },
    ],
    utilization: [
      { label: "W1", value: 0.52 }, { label: "W2", value: 0.58 }, { label: "W3", value: 0.61 },
      { label: "W4", value: 0.55 }, { label: "W5", value: 0.64 }, { label: "W6", value: 0.68 },
      { label: "W7", value: 0.675 },
    ],
  };
}

export function getSettlementFeed(): SettlementEvent[] {
  return [
    { id: "s1", asset: "RLUSD", amount: 188180, from: "vault", to: "Aceros de Monterrey", kind: "advance", secondsAgo: 12, txHash: hash("feed1") },
    { id: "s2", asset: "MXNB", amount: 3284500, from: "AMM", to: "Sensores Tijuana", kind: "fx", secondsAgo: 48, txHash: hash("feed2") },
    { id: "s3", asset: "RLUSD", amount: 263400, from: "General Motors", to: "vault", kind: "repayment", secondsAgo: 96, txHash: hash("feed3") },
    { id: "s4", asset: "RLUSD", amount: 138285, from: "vault", to: "Arneses del Bajío", kind: "advance", secondsAgo: 173, txHash: hash("feed4") },
    { id: "s5", asset: "MXNB", amount: 1492000, from: "AMM", to: "Cableados Juárez", kind: "fx", secondsAgo: 240, txHash: hash("feed5") },
  ];
}
