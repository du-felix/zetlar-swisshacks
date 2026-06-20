// Shared formatting helpers + explorer links.

export const fmtUSD = (v: string | number, digits = 2) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(v));

// Render pesos with an explicit "MXN" suffix (es-MX uses "$", which collides
// visually with USD). e.g. "813,007.22 MXN".
export const fmtMXN = (v: string | number, digits = 2) =>
  `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(v))} MXN`;

export const fmtMoney = (v: string | number, currency: string, digits = 2) =>
  currency === "MXN" ? fmtMXN(v, digits) : fmtUSD(v, digits);

export const fmtNum = (v: string | number, digits = 0) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(v));

// Decimal fraction → percent. APR / probability fields come back as decimals
// where 0.10 = 10%. Negative tails render with a real minus sign ("−11.8%").
export const fmtPct = (v: string | number, digits = 1) => {
  const n = Number(v) * 100;
  const sign = n < 0 ? "−" : "";
  return `${sign}${Math.abs(n).toFixed(digits)}%`;
};

export const shortHash = (h: string) =>
  h && h.length > 18 ? `${h.slice(0, 10)}…${h.slice(-6)}` : h;
export const shortId = (h: string) =>
  h && h.length > 14 ? `${h.slice(0, 8)}…${h.slice(-4)}` : h;
export const shortAddr = (a: string) =>
  a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;

const EXPLORER = (
  import.meta.env.VITE_XRPL_EXPLORER ?? "https://devnet.xrpl.org"
).replace(/\/$/, "");

export const txUrl = (h: string) => `${EXPLORER}/transactions/${h}`;
export const acctUrl = (a: string) => `${EXPLORER}/accounts/${a}`;
