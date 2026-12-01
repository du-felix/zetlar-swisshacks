// Pulled from the app's design tokens (frontend/src/index.css)
export const C = {
  bg: "#eef2f8",
  surface: "#ffffff",
  panel2: "#f4f7fc",
  line: "#e4eaf3",
  ink: "#0f1c2e",
  ink2: "#33425a",
  muted: "#5d6b82",
  mint: "#0e9e7a",
  mintDeep: "#0a8063",
  mintBg: "#e6f6f0",
  blue: "#2563eb",
  blueBg: "#e9effe",
  amber: "#b7791f",
  amberBg: "#fdf4e3",
  danger: "#dc2626",
  // dark "show the rails" reveal
  dark: "#0c1322",
  darkPanel: "#111c2e",
  cyan: "#38e0c8",
  // tranche palette (ladder protocol)
  senior: "#2563eb",
  seniorBg: "#e9effe",
  junior: "#0e9e7a",
  juniorBg: "#e6f6f0",
  holdback: "#b7791f",
  holdbackBg: "#fdf4e3",
  loss: "#dc2626",
} as const;

// Zetlar identity v2 (Julius Baer redesign) — matches frontend/src/index.css tokens.
export const Z = {
  base: "#f5f7fb",
  surface: "#ffffff",
  panel2: "#eef2f8",
  line: "#e4e9f2",
  line2: "#d6deeb",
  navy: "#161e45",
  navy2: "#1d2752",
  ink: "#131726",
  muted: "#5b6486",
  blue: "#3a53e0",
  blue2: "#5468f2",
  mint: "#2f7d5d",
} as const;

export const ARCHIVO = "'Archivo', system-ui, sans-serif";

// Deck palette — sampled from Zetlar_Deck__visual_.pdf (light theme, blue accent).
export const D = {
  bg: "#f6f8fc",
  bg2: "#eef2fb",
  surface: "#ffffff",
  panel: "#f1f4fb",
  line: "#e3e8f3",
  line2: "#d4dcec",
  navy: "#161e45",
  ink: "#0f1830",
  ink2: "#2b3550",
  muted: "#5b6486",
  faint: "#97a0bb",
  blue: "#3a53e0",
  blue2: "#5468f2",
  blueSoft: "#e9edfd",
  green: "#1f9d57",
  greenSoft: "#e2f5ea",
  amber: "#c2791a",
  amberSoft: "#fbf0db",
  red: "#d83a34",
  redSoft: "#fbe7e6",
} as const;

export const FONT = "'Inter', system-ui, -apple-system, Segoe UI, sans-serif";
export const MONO = "'Roboto Mono', ui-monospace, 'SF Mono', Menlo, monospace";
