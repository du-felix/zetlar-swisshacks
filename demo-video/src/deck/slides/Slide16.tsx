import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card, useReveal } from "../kit";

const COLS = 12, ROWS = 7;

const hexToRgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: string, b: string, t: number) => {
  const A = hexToRgb(a), B = hexToRgb(b);
  return `rgb(${A.map((c, i) => Math.round(c + (B[i] - c) * t)).join(",")})`;
};
const ramp = (p: number) => (p < 0.5 ? mix("#e8f5ee", D.amber, p / 0.5) : mix(D.amber, "#a31712", (p - 0.5) / 0.5));

const Heat: React.FC = () => {
  const cw = 104, ch = 60, gap = 4;
  const gridW = COLS * (cw + gap) - gap;
  return (
    <div style={{ position: "relative", width: gridW, margin: "0 auto" }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${COLS}, ${cw}px)`, gap }}>
        {Array.from({ length: ROWS * COLS }).map((_, idx) => {
          const r = Math.floor(idx / COLS), c = idx % COLS;
          const x = c / (COLS - 1);             // leverage
          const y = (ROWS - 1 - r) / (ROWS - 1); // correlation (top = high)
          const p = Math.min(1, Math.pow(x, 2.3) * (0.55 + 0.45 * y));
          const a = useReveal(6 + c * 1.6 + r * 0.8, 10);
          return <div key={idx} style={{ width: cw, height: ch, borderRadius: 5, background: ramp(p), opacity: a }} />;
        })}
      </div>
      {/* we-operate box over the pale left region */}
      <div style={{
        position: "absolute", left: -3, top: -3, width: 3.4 * (cw + gap), height: ROWS * (ch + gap) - gap + 6,
        border: `2.5px solid ${D.green}`, borderRadius: 10, opacity: useReveal(40, 16),
      }}>
        <div style={{ position: "absolute", top: -30, left: 0, fontFamily: MONO, fontSize: 14, fontWeight: 700, color: D.green }}>we operate · capped below the knee</div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontFamily: MONO, fontSize: 14, color: D.muted }}>
        <span>leverage →</span>
        <span>pale = safe · dark = ruin</span>
      </div>
      <div style={{ position: "absolute", left: -150, top: "40%", fontFamily: MONO, fontSize: 14, color: D.muted, transform: "rotate(-90deg)" }}>correlation ↑</div>
    </div>
  );
};

export const Slide16: React.FC = () => (
  <DeckFrame no="A6" kicker="Appendix · The danger map" page={16}
    title={<>Where it blows up: <span style={{ color: D.blue }}>leverage × correlation</span></>}
    subtitle="P(ruin) across the whole leverage × correlation plane. Ruin is governed mainly by leverage — the dark right edge — and deepened by correlation. We operate in the pale region, where ruin stays near zero across every correlation regime.">
    <Card delay={4} pad={30} style={{ width: "fit-content", margin: "0 auto", paddingTop: 44, paddingLeft: 60 }}>
      <Heat />
    </Card>
  </DeckFrame>
);
