import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Stat, Card } from "../kit";

export const Slide11: React.FC = () => (
  <DeckFrame no="A1" kicker="Appendix · The math" page={11}
    title={<>One equation behind <span style={{ color: D.blue }}>every result</span></>}
    subtitle="The headline conclusion — return and risk amplify together — is structural, derived from the cash flows, not assumed.">
    <div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 26 }}>
        <Stat to={300} suffix="k+" delay={6} dur={30} color={D.blue} label="paths per scenario" sub="Monte-Carlo, from scratch" />
        <Stat staticValue="26 / 26" delay={12} color={D.green} label="invariants verified" sub="the engine checks itself" />
        <Stat staticValue="0.06s" delay={18} color={D.ink} label="to run 300k × 8-rung paths" sub="fast enough to price live" />
      </div>

      <Card delay={22} pad={36} accent={D.blue}>
        <div style={{ fontFamily: MONO, fontSize: 52, fontWeight: 700, color: D.ink, textAlign: "center", letterSpacing: -1 }}>
          profit&nbsp; = &nbsp;Σ(payoff − price)&nbsp; − &nbsp;<span style={{ color: D.blue }}>r · Σ loans</span>
        </div>
        <div style={{ fontSize: 19, color: D.muted, textAlign: "center", marginTop: 22, lineHeight: 1.5, maxWidth: 1300, marginLeft: "auto", marginRight: "auto" }}>
          Leverage doesn't change the sum of invoice outcomes — it only adds interest cost and shrinks the equity base.
          <b style={{ color: D.ink }}> Carry is everything:</b> it only pays when spread &gt; funding cost.
        </div>
      </Card>
    </div>
  </DeckFrame>
);
