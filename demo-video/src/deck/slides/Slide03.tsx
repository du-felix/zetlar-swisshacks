import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card, Num, LineChart, Pill, useReveal } from "../kit";

export const Slide03: React.FC = () => {
  const chartFade = useReveal(12, 30);
  return (
    <DeckFrame no="02" kicker="Why now" page={3}
      title={<>Two tailwinds just <span style={{ color: D.blue }}>collided</span></>}
      subtitle="Nearshoring is flooding the corridor with receivables — and the on-chain rail to tranche and finance them just shipped.">
      <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: 36, alignItems: "stretch" }}>
        {/* trade growth chart */}
        <Card delay={10} pad={28} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontFamily: MONO, fontSize: 64, fontWeight: 700, color: D.ink, lineHeight: 1 }}>
                $<Num to={872} delay={16} />B
              </div>
              <div style={{ fontSize: 16, color: D.muted, marginTop: 8 }}>US two-way goods trade · US Census Bureau</div>
            </div>
            <Pill bg={D.blueSoft} fg={D.blue} dot>#1 partner since 2023</Pill>
          </div>
          <div style={{ opacity: chartFade }}>
            <LineChart points={[380, 430, 470, 520, 610, 700, 790, 872]} width={620} height={250} delay={12} color={D.blue} fill strokeWidth={4} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 14, color: D.faint }}>
            <span>2018</span><span>Mexico overtakes China</span><span>2026</span>
          </div>
        </Card>

        {/* the rail shipped */}
        <Card delay={22} accent={D.blue} pad={30} style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, color: D.blue, letterSpacing: 1 }}>JUN 11, 2026</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: D.ink, marginTop: 14, lineHeight: 1.35 }}>
            Ripple + Bitso put RLUSD and MXNB on the XRPL Permissioned DEX — with a vault, a lending
            protocol and an AMM.
          </div>
          <div style={{ marginTop: 20, padding: 18, background: D.blueSoft, borderRadius: 14, fontSize: 19, fontWeight: 600, color: D.navy, lineHeight: 1.45 }}>
            The exact DeFi primitives to tranche and lever credit on-chain. No other chain has them
            for this corridor.
          </div>
        </Card>
      </div>
    </DeckFrame>
  );
};
