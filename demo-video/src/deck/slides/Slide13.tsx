import React from "react";
import { D } from "../../theme";
import { DeckFrame, Card, useReveal } from "../kit";

const CliffChart: React.FC = () => {
  const draw = useReveal(8, 36);
  const W = 1380, H = 460, pad = 54;
  const xs = Array.from({ length: 44 }, (_, i) => i / 43);
  const roe = (x: number) => 0.14 + 0.78 * x;
  const ruin = (x: number) => (x < 0.62 ? 0.02 + 0.05 * x : 0.045 + Math.pow((x - 0.62) / 0.38, 2.4) * 0.92);
  const X = (x: number) => pad + x * (W - 2 * pad);
  const Y = (v: number) => H - pad - v * (H - 2 * pad);
  const path = (fn: (x: number) => number) => xs.map((x, i) => `${i === 0 ? "M" : "L"} ${X(x).toFixed(1)} ${Y(fn(x)).toFixed(1)}`).join(" ");
  const len = 2400;
  const kneeX = X(0.62);
  return (
    <svg width={W} height={H} style={{ overflow: "visible" }}>
      <rect x={pad} y={pad} width={kneeX - pad} height={H - 2 * pad} fill={D.green} opacity={0.06 * draw} />
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      <line x1={kneeX} y1={pad} x2={kneeX} y2={H - pad} stroke={D.amber} strokeWidth={2} strokeDasharray="6 6" opacity={draw} />
      <text x={kneeX + 10} y={pad + 20} fontFamily="monospace" fontSize={16} fontWeight={700} fill={D.amber} opacity={draw}>the knee</text>
      <text x={pad + 14} y={H - pad - 18} fontFamily="monospace" fontSize={16} fontWeight={700} fill={D.green} opacity={draw}>we operate here — capped below the knee</text>
      <path d={path(roe)} fill="none" stroke={D.green} strokeWidth={5} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      <path d={path(ruin)} fill="none" stroke={D.red} strokeWidth={5} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      <text x={X(0.30)} y={Y(roe(0.30)) - 14} fontFamily="monospace" fontSize={16} fontWeight={700} fill={D.green} opacity={draw}>mean ROE ↑</text>
      <text x={X(0.86)} y={Y(ruin(0.86)) - 14} textAnchor="end" fontFamily="monospace" fontSize={16} fontWeight={700} fill={D.red} opacity={draw}>P(ruin) ↑</text>
      <text x={W - pad} y={H - pad + 24} textAnchor="end" fontFamily="monospace" fontSize={14} fill={D.faint}>leverage →</text>
    </svg>
  );
};

export const Slide13: React.FC = () => (
  <DeckFrame no="A3" kicker="Appendix · Leverage" page={13}
    title={<>Leverage amplifies both ways — <span style={{ color: D.blue }}>ruin has a cliff</span></>}
    subtitle="Mean ROE rises smoothly with leverage, while ruin stays near zero — until the equity base thins, then it jumps off a cliff. The best risk-adjusted leverage sits at that knee, and our covenant caps us below it.">
    <Card delay={6} pad={24}><CliffChart /></Card>
  </DeckFrame>
);
