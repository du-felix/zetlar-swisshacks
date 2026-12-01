import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card, Num, useReveal, usePop } from "../kit";

const Scenario: React.FC<{
  delay: number; name: string; lev: string; typ: number; avg: number; bad: number; down: string;
}> = ({ delay, name, lev, typ, avg, bad, down }) => {
  const r = usePop(delay);
  const cols: [string, React.ReactNode][] = [
    ["Typical yr", <Num to={typ} delay={delay + 8} decimals={1} prefix="+" suffix="%" style={{ color: D.green }} />],
    ["Avg yr", <Num to={avg} delay={delay + 12} decimals={1} prefix="+" suffix="%" style={{ color: D.ink }} />],
    ["Bad yr", <Num to={bad} delay={delay + 16} decimals={0} suffix="%" style={{ color: D.red }} />],
    ["Down yrs", <span style={{ fontFamily: MONO, color: D.amber }}>{down}</span>],
  ];
  return (
    <div style={{ ...r, background: D.surface, border: `1px solid ${D.line}`, borderRadius: 18, padding: 24, boxShadow: "0 18px 40px -30px rgba(16,28,46,0.4)" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <div style={{ fontSize: 24, fontWeight: 800, color: D.ink }}>{name}</div>
        <div style={{ fontFamily: MONO, fontSize: 17, color: D.muted }}>{lev}</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginTop: 16 }}>
        {cols.map(([k, v]) => (
          <div key={k}>
            <div style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase", color: D.faint }}>{k}</div>
            <div style={{ fontFamily: MONO, fontSize: 30, fontWeight: 700, marginTop: 4 }}>{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

const CliffChart: React.FC = () => {
  const draw = useReveal(40, 46);
  const W = 600, H = 320, pad = 40;
  // mean ROE: smooth rise; P(ruin): hockey stick after the knee
  const lev = Array.from({ length: 40 }, (_, i) => i / 39);
  const roe = (x: number) => 0.15 + 0.75 * x;
  const ruin = (x: number) => (x < 0.62 ? 0.02 + 0.04 * x : 0.04 + Math.pow((x - 0.62) / 0.38, 2.4) * 0.92);
  const X = (x: number) => pad + x * (W - 2 * pad);
  const Y = (v: number) => H - pad - v * (H - 2 * pad);
  const path = (fn: (x: number) => number) => lev.map((x, i) => `${i === 0 ? "M" : "L"} ${X(x).toFixed(1)} ${Y(fn(x)).toFixed(1)}`).join(" ");
  const len = 1400;
  const kneeX = X(0.62);
  return (
    <svg width={W} height={H} style={{ overflow: "visible" }}>
      <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      <line x1={pad} y1={pad} x2={pad} y2={H - pad} stroke={D.line2} strokeWidth={1.5} />
      {/* knee marker */}
      <line x1={kneeX} y1={pad} x2={kneeX} y2={H - pad} stroke={D.amber} strokeWidth={1.5} strokeDasharray="5 5" opacity={draw} />
      <rect x={pad} y={pad} width={kneeX - pad} height={H - 2 * pad} fill={D.green} opacity={0.05 * draw} />
      <text x={kneeX + 8} y={pad + 18} fontFamily="monospace" fontSize={14} fill={D.amber} opacity={draw}>the knee</text>
      <text x={pad + 6} y={pad - 8} fontFamily="monospace" fontSize={13} fill={D.muted} opacity={draw}>mean ROE ↑   ·   P(ruin) ↑</text>
      <path d={path(roe)} fill="none" stroke={D.green} strokeWidth={4} strokeLinecap="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      <path d={path(ruin)} fill="none" stroke={D.red} strokeWidth={4} strokeLinecap="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
      <text x={W - pad} y={H - pad + 22} textAnchor="end" fontFamily="monospace" fontSize={13} fill={D.faint}>leverage →</text>
    </svg>
  );
};

export const Slide06: React.FC = () => (
  <DeckFrame no="05" kicker="The proof · Monte Carlo" page={6}
    title={<>300k paths: an equity return, <span style={{ color: D.blue }}>mapped tail</span></>}
    subtitle="We didn't guess. A from-scratch engine — 300,000+ paths, 26 validated invariants — says this is an equity-like return with a fat left tail, and shows us exactly where the cliff is.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 640px", gap: 36, alignItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <Scenario delay={14} name="Prudent" lev="~2.7× leverage" typ={17.5} avg={8.9} bad={-45} down="1 in 6" />
        <Scenario delay={26} name="Moderate" lev="~6.4× leverage" typ={42} avg={22.8} bad={-63} down="1 in 4" />
        <div style={{ fontSize: 17, color: D.ink2, lineHeight: 1.5, marginTop: 4 }}>
          An equity return, not a "safe 8%." <b style={{ color: D.red }}>Ruin has a cliff</b> — and we operate below the knee.
        </div>
      </div>
      <Card delay={36} pad={22}>
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: D.muted, marginBottom: 8 }}>Ruin has a cliff — stay below the knee</div>
        <CliffChart />
      </Card>
    </div>
  </DeckFrame>
);
