import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card, useReveal } from "../kit";

// leverage t in [0,1] → tail risk accelerates (x), return saturates (y)
const PTS = Array.from({ length: 11 }, (_, i) => {
  const t = i / 10;
  return { t, x: Math.pow(t, 1.9), y: Math.pow(t, 0.62) };
});
const KNEE = 4; // index of the knee point

const Chart: React.FC = () => {
  const draw = useReveal(8, 34);
  const W = 1180, H = 470, pad = 64;
  const X = (x: number) => pad + x * (W - 2 * pad);
  const Y = (y: number) => H - pad - y * (H - 2 * pad);
  const d = PTS.map((p, i) => `${i === 0 ? "M" : "L"} ${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ");
  const len = 2200;
  const knee = PTS[KNEE];
  return (
    <svg width={W} height={H} style={{ overflow: "visible", margin: "0 auto", display: "block" }}>
      {/* axes */}
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      <text x={W - pad} y={H - pad + 30} textAnchor="end" fontFamily="monospace" fontSize={15} fill={D.muted}>tail risk (CVaR) →</text>
      <text x={pad - 14} y={pad - 16} textAnchor="start" fontFamily="monospace" fontSize={15} fill={D.muted}>return ↑</text>
      {/* tangent-from-origin (best return per unit tail risk) */}
      <line x1={pad} y1={H - pad} x2={X(knee.x)} y2={Y(knee.y)} stroke={D.green} strokeWidth={1.5} strokeDasharray="5 6" opacity={0.7 * draw} />
      {/* the frontier curve */}
      <path d={d} fill="none" stroke={D.blue} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      {/* points pop along the curve */}
      {PTS.map((p, i) => {
        const a = useReveal(10 + i * 2.2, 10);
        const isKnee = i === KNEE;
        return <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={isKnee ? 11 : 6} fill={isKnee ? D.amber : D.blue} opacity={a} />;
      })}
      {/* knee + we-operate labels */}
      <g opacity={draw}>
        <text x={X(knee.x) - 8} y={Y(knee.y) - 20} textAnchor="end" fontFamily="monospace" fontSize={16} fontWeight={700} fill={D.amber}>the knee</text>
        <text x={X(knee.x) - 8} y={Y(knee.y) + 2} textAnchor="end" fontFamily="monospace" fontSize={13} fill={D.green}>we operate here ✓</text>
        <text x={X(PTS[10].x)} y={Y(PTS[10].y) - 16} textAnchor="end" fontFamily="monospace" fontSize={13} fill={D.faint}>seductive top-right — max leverage</text>
      </g>
    </svg>
  );
};

export const Slide15: React.FC = () => (
  <DeckFrame no="A5" kicker="Appendix · Risk–return" page={15}
    title={<>The best leverage is the <span style={{ color: D.blue }}>knee, not the max</span></>}
    subtitle="Every leverage level plotted in tail-risk vs return space. Return keeps climbing past the knee — but tail risk climbs faster. The best return-per-unit-of-tail-risk sits at the knee — where we operate, not the seductive top-right.">
    <Card delay={4} pad={20} style={{ maxWidth: 1320, margin: "0 auto", width: "100%" }}>
      <Chart />
    </Card>
  </DeckFrame>
);
