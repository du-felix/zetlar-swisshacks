import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card, Num, useReveal } from "../kit";

const CorrChart: React.FC = () => {
  const draw = useReveal(8, 36);
  const W = 900, H = 420, pad = 50;
  const xs = Array.from({ length: 40 }, (_, i) => i / 39);
  const mean = (_x: number) => 0.5; // flat
  const ruin = (x: number) => 0.05 + Math.pow(x, 1.7) * 0.9; // rises ~10x
  const X = (x: number) => pad + x * (W - 2 * pad);
  const Y = (v: number) => H - pad - v * (H - 2 * pad);
  const path = (fn: (x: number) => number) => xs.map((x, i) => `${i === 0 ? "M" : "L"} ${X(x).toFixed(1)} ${Y(fn(x)).toFixed(1)}`).join(" ");
  const len = 1700;
  return (
    <svg width={W} height={H} style={{ overflow: "visible" }}>
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      <path d={path(mean)} fill="none" stroke={D.blue} strokeWidth={5} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      <path d={path(ruin)} fill="none" stroke={D.red} strokeWidth={5} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      <text x={X(0.5)} y={Y(mean(0.5)) - 16} textAnchor="middle" fontFamily="monospace" fontSize={16} fontWeight={700} fill={D.blue} opacity={draw}>mean ROE — flat</text>
      <text x={X(0.95)} y={Y(ruin(0.95)) - 14} textAnchor="end" fontFamily="monospace" fontSize={16} fontWeight={700} fill={D.red} opacity={draw}>P(ruin) ×10</text>
      <text x={pad} y={H - pad + 24} fontFamily="monospace" fontSize={14} fill={D.faint}>ρ = 0</text>
      <text x={W - pad} y={H - pad + 24} textAnchor="end" fontFamily="monospace" fontSize={14} fill={D.faint}>correlation → 0.5</text>
    </svg>
  );
};

export const Slide14: React.FC = () => (
  <DeckFrame no="A4" kicker="Appendix · Correlation" page={14}
    title={<>Correlation is the <span style={{ color: D.blue }}>silent killer</span></>}
    subtitle="Hold the marginal default rates fixed and raise co-movement: the mean barely moves, but the ruin probability multiplies ~10×. Concentration in one corridor is the danger — and origination data is exactly what lets us measure and diversify it.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 420px", gap: 36, alignItems: "center" }}>
      <Card delay={6} pad={22}><CorrChart /></Card>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 15, letterSpacing: 1, textTransform: "uppercase", color: D.muted }}>ruin probability</div>
        <div style={{ fontFamily: MONO, fontSize: 150, fontWeight: 700, color: D.red, lineHeight: 1 }}><Num to={10} prefix="×" delay={10} dur={30} /></div>
        <div style={{ fontSize: 18, color: D.ink2, marginTop: 8, lineHeight: 1.45 }}>as correlation rises 0 → 0.5. Origination data is exactly what lets us measure and diversify it.</div>
      </div>
    </div>
  </DeckFrame>
);
