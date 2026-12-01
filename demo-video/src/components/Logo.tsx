import React from "react";
import { Z, ARCHIVO } from "../theme";

// Zetlar identity v2 (matches frontend Brand.tsx): navy tile, blue { } braces, white Z.
export const ZetlarMark: React.FC<{ size?: number; radius?: number }> = ({ size = 96, radius }) => (
  <svg width={size} height={size} viewBox="0 0 360 360" role="img" aria-label="Zetlar">
    <rect x="6" y="6" width="348" height="348" rx={radius ?? 100} fill={Z.navy} />
    <g transform="translate(28,86) scale(0.86)" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M70 22 C52 22 54 42 54 60 C54 84 44 92 30 102 C44 112 54 120 54 144 C54 162 52 182 70 182" stroke={Z.blue2} strokeWidth="13" />
      <path d="M290 22 C308 22 306 42 306 60 C306 84 316 92 330 102 C316 112 306 120 306 144 C306 162 308 182 290 182" stroke={Z.blue2} strokeWidth="13" />
      <path d="M118 46 H238 L118 158 H238" stroke="#FFFFFF" strokeWidth="24" />
    </g>
  </svg>
);

const Brace: React.FC<{ d: string; size: number }> = ({ d, size }) => (
  <svg viewBox="0 0 80 200" fill="none" style={{ height: size * 0.92, width: "auto", flexShrink: 0 }} aria-hidden>
    <path d={d} stroke={Z.blue} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Wordmark: React.FC<{ fontSize?: number; tone?: "ink" | "light" }> = ({ fontSize = 30, tone = "ink" }) => {
  const text = tone === "light" ? "#ffffff" : Z.navy;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: `${fontSize * 0.14}px`, lineHeight: 1 }}>
      <Brace d="M62 20 C42 20 44 40 44 58 C44 82 30 92 16 102 C30 112 44 122 44 146 C44 164 42 184 62 184" size={fontSize} />
      <span style={{ fontFamily: ARCHIVO, fontWeight: 800, letterSpacing: "-0.04em", color: text, fontSize, textTransform: "lowercase" }}>zetlar</span>
      <Brace d="M18 20 C38 20 36 40 36 58 C36 82 50 92 64 102 C50 112 36 122 36 146 C36 164 38 184 18 184" size={fontSize} />
    </span>
  );
};
