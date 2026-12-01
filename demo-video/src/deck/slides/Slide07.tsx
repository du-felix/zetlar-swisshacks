import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Num, Bars, usePop, useReveal } from "../kit";

const STEPS = [
  "Originate factoring",
  "Proprietary default data",
  "Price & cap leverage",
  "Survive the tail",
  "Attract cheaper capital",
];

const Flywheel: React.FC = () => {
  const ring = useReveal(8, 40);
  const W = 700, H = 560, cx = 350, cy = 280, r = 200;
  return (
    <div style={{ position: "relative", width: W, height: H }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <marker id="fw-arrow" markerWidth="12" markerHeight="12" refX="6" refY="6" orient="auto">
            <path d="M2,2 L10,6 L2,10 Z" fill={D.blue} />
          </marker>
        </defs>
        {/* rotating loop hint */}
        <circle cx={cx} cy={cy} r={r - 70} fill="none" stroke={D.blue} strokeWidth={3}
          strokeDasharray={`${2 * Math.PI * (r - 70)}`} strokeDashoffset={`${2 * Math.PI * (r - 70) * (1 - ring)}`}
          transform={`rotate(-90 ${cx} ${cy})`} opacity={0.35} strokeLinecap="round" markerEnd="url(#fw-arrow)" />
        <text x={cx} y={cy - 6} textAnchor="middle" fontFamily={MONO} fontSize={18} fontWeight={700} fill={D.blue}>the data</text>
        <text x={cx} y={cy + 20} textAnchor="middle" fontFamily={MONO} fontSize={18} fontWeight={700} fill={D.blue}>flywheel</text>
      </svg>
      {STEPS.map((s, i) => {
        const a = (i / STEPS.length) * 2 * Math.PI - Math.PI / 2;
        const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
        const pop = usePop(12 + i * 8);
        return (
          <div key={s} style={{
            position: "absolute", left: x - 95, top: y - 42, width: 190, ...pop,
            background: D.surface, border: `1px solid ${D.line}`, borderRadius: 14, padding: "12px 14px",
            boxShadow: "0 14px 30px -22px rgba(16,28,46,0.5)", textAlign: "center",
          }}>
            <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, borderRadius: 999, background: D.blue, color: "#fff", fontFamily: MONO, fontWeight: 700, fontSize: 14 }}>{i + 1}</div>
            <div style={{ fontSize: 15.5, fontWeight: 700, color: D.ink, marginTop: 7, lineHeight: 1.2 }}>{s}</div>
          </div>
        );
      })}
    </div>
  );
};

export const Slide07: React.FC = () => (
  <DeckFrame no="06" kicker="The moat" page={7}
    title={<>You can't safely lever what you <span style={{ color: D.blue }}>can't price</span></>}
    subtitle="Our model proves it: correlation — defaults moving together — barely touches the average but multiplies the chance of ruin ~10×. Pricing that is the whole game. We can, because we originate.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 560px", gap: 40, alignItems: "center" }}>
      <Flywheel />
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div>
          <div style={{ fontSize: 130, fontWeight: 800, color: D.red, lineHeight: 1 }}>
            <Num to={10} delay={20} dur={36} prefix="×" />
          </div>
          <div style={{ fontSize: 19, color: D.muted, marginTop: 6 }}>probability of ruin, as correlation rises 0 → 0.5</div>
        </div>
        <div style={{ background: D.surface, border: `1px solid ${D.line}`, borderRadius: 16, padding: "18px 22px" }}>
          <Bars delay={30} height={200} max={10} data={[
            { label: "correlation 0", value: 1, color: D.green, display: "~1×" },
            { label: "correlation 0.5", value: 10, color: D.red, display: "~10×" },
          ]} />
        </div>
        <div style={{ fontSize: 17, color: D.ink2, lineHeight: 1.5 }}>
          Outside capital sees a spreadsheet. <b>We see which Mexican SMBs and US buyers actually default, and when</b> — CFDI-verified, loan-level.
        </div>
      </div>
    </div>
  </DeckFrame>
);
