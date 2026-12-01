import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Num, useRise, useReveal } from "../kit";

const RUNGS = ["#7d8ff5", "#6479f2", "#5168ef", "#3f57ea", "#3a53e0"];

const Tower: React.FC = () => (
  <div style={{ display: "flex", alignItems: "flex-end", gap: 26 }}>
    <div style={{ display: "flex", flexDirection: "column-reverse", gap: 8, width: 340 }}>
      <div style={{ ...useRise(10, 18), background: D.navy, color: "#fff", borderRadius: 10, padding: "16px 18px", fontWeight: 700, fontSize: 18 }}>
        your equity · 1×
      </div>
      {RUNGS.map((c, i) => (
        <div key={i} style={{ ...useRise(16 + i * 6, 26), background: c, color: "#fff", borderRadius: 10, padding: "13px 18px", fontFamily: MONO, fontSize: 16, fontWeight: 600 }}>
          receivable · rung {i + 1}
        </div>
      ))}
    </div>
    <div style={{ ...useRise(48), alignSelf: "center", textAlign: "center" }}>
      <div style={{ fontFamily: MONO, fontSize: 56, fontWeight: 700, color: D.blue }}>
        ≈<Num to={6} delay={50} suffix="×" />
      </div>
      <div style={{ fontSize: 15, color: D.muted, marginTop: 4 }}>the book</div>
      <div style={{ fontSize: 14, color: D.faint, marginTop: 14, maxWidth: 150 }}>each loan buys the next</div>
    </div>
  </div>
);

const Split: React.FC = () => {
  const grow = useReveal(30, 36);
  const H = 380;
  return (
    <div style={{ display: "flex", gap: 22, alignItems: "stretch" }}>
      <div style={{ width: 150, height: H, display: "flex", flexDirection: "column", borderRadius: 14, overflow: "hidden", border: `1px solid ${D.line}` }}>
        <div style={{ height: H * 0.84 * grow, background: D.blue, color: "#fff", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
          <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: 1 }}>SENIOR</div>
          <div style={{ fontFamily: MONO, fontSize: 34, fontWeight: 700 }}><Num to={84} delay={34} suffix="%" /></div>
        </div>
        <div style={{ flex: 1, background: D.navy, color: "#fff", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
          <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: 1 }}>EQUITY</div>
          <div style={{ fontFamily: MONO, fontSize: 28, fontWeight: 700, color: "#7dffc0" }}><Num to={16} delay={40} suffix="%" /></div>
        </div>
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 18 }}>
        <div style={{ ...useRise(38) }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 20, fontWeight: 800, color: D.blue }}>Senior tranche</span>
            <span style={{ fontFamily: MONO, fontSize: 14, background: D.blueSoft, color: D.blue, padding: "3px 10px", borderRadius: 999 }}>earns 15.6%</span>
          </div>
          <div style={{ fontSize: 16, color: D.ink2, marginTop: 6, lineHeight: 1.45 }}>Institutions buy this. Steady, protected — earns the funding rate, shielded by our equity below it.</div>
        </div>
        <div style={{ ...useRise(46) }}>
          <span style={{ fontSize: 20, fontWeight: 800, color: D.navy }}>Equity tranche</span>
          <div style={{ fontSize: 16, color: D.ink2, marginTop: 6, lineHeight: 1.45 }}>We keep the levered residual — and take the first loss, so the senior never does.</div>
        </div>
      </div>
    </div>
  );
};

export const Slide04: React.FC = () => (
  <DeckFrame no="03" kicker="The product" page={4}
    title={<>One slice of equity, a <span style={{ color: D.blue }}>tower of receivables</span></>}
    subtitle="Buy a discounted invoice. Re-pledge it, borrow, and buy the next. A thin equity base controls a tall stack of receivables and the spreads compound — then we tranche it for institutions.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 60, alignItems: "center" }}>
      <Tower />
      <Split />
    </div>
  </DeckFrame>
);
