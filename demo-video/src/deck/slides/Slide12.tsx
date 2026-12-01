import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card, Num, useReveal } from "../kit";

const N = 44;
const VAR_I = 7; // bars left of this are the worst-5% tail
// right-shifted bell with a thin long left tail
const heights = Array.from({ length: N }, (_, i) => {
  const t = (i - 28) / 7;
  const bell = Math.exp(-(t * t) / 2);
  const tail = i < 10 ? 0.03 * Math.exp(-(i - 1) / 4) : 0;
  return Math.max(0.012, bell + tail);
});

const TailChart: React.FC = () => {
  const draw = useReveal(8, 32);
  const W = 1180, H = 360, pad = 30;
  const bw = (W - 2 * pad) / N;
  const maxH = Math.max(...heights);
  const varX = pad + VAR_I * bw + bw / 2;
  return (
    <svg width={W} height={H} style={{ overflow: "visible" }}>
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      {heights.map((h, i) => {
        const bh = (h / maxH) * (H - 2 * pad) * draw;
        const tail = i < VAR_I;
        return <rect key={i} x={pad + i * bw + 2} y={H - pad - bh} width={bw - 4} height={bh}
          fill={tail ? D.red : D.blue} opacity={tail ? 0.9 : 0.75} rx={3} />;
      })}
      {/* VaR line */}
      <line x1={varX} y1={pad - 6} x2={varX} y2={H - pad} stroke={D.green} strokeWidth={2} strokeDasharray="5 5" opacity={draw} />
      <text x={varX + 8} y={pad + 6} fontFamily="monospace" fontSize={15} fontWeight={700} fill={D.green} opacity={draw}>VaR 95 = +7.7%</text>
      <text x={pad + 4} y={pad + 6} fontFamily="monospace" fontSize={15} fontWeight={700} fill={D.red} opacity={draw}>◄ worst 5% · CVaR 95 = −40%</text>
      <text x={W - pad} y={H - pad + 22} textAnchor="end" fontFamily="monospace" fontSize={13} fill={D.faint}>annual return →</text>
    </svg>
  );
};

export const Slide12: React.FC = () => (
  <DeckFrame no="A2" kicker="Appendix · The tail" page={12}
    title={<>Standard metrics lie; <span style={{ color: D.blue }}>Expected Shortfall</span> doesn't</>}
    subtitle="VaR 95 is +7.7% — positive, because losses are rare. A VaR-only report would call this tail-heavy book 'safe.' The truth is in the tail: CVaR 95 is −40%.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 300px", gap: 30, alignItems: "center" }}>
      <Card delay={6} pad={22}><TailChart /></Card>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div>
          <div style={{ fontSize: 14, letterSpacing: 1, textTransform: "uppercase", color: D.muted }}>VaR 95</div>
          <div style={{ fontFamily: MONO, fontSize: 56, fontWeight: 700, color: D.green }}><Num to={7.7} decimals={1} prefix="+" suffix="%" delay={10} dur={28} /></div>
          <div style={{ fontSize: 14, color: D.muted }}>looks safe — losses are rare</div>
        </div>
        <div>
          <div style={{ fontSize: 14, letterSpacing: 1, textTransform: "uppercase", color: D.muted }}>CVaR 95</div>
          <div style={{ fontFamily: MONO, fontSize: 56, fontWeight: 700, color: D.red }}><Num to={-40} suffix="%" delay={16} dur={28} /></div>
          <div style={{ fontSize: 14, color: D.muted }}>the truth, in the tail</div>
        </div>
        <div style={{ fontSize: 17, color: D.ink2, lineHeight: 1.45, marginTop: 4 }}>We price risk with <b>Expected Shortfall</b>, never VaR alone.</div>
      </div>
    </div>
  </DeckFrame>
);
