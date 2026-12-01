import React from "react";
import { AbsoluteFill } from "remotion";
import { D, FONT, MONO } from "../../theme";
import { Wordmark } from "../../components/Logo";
import { useRise, usePop, Pill } from "../kit";

export const Slide01: React.FC = () => {
  const logo = useRise(2, 12);
  const kick = useRise(14, 12);
  const l1 = useRise(22);
  const l2 = useRise(32);
  const sub = useRise(46);
  const pills = usePop(58);

  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, #ffffff 0%, ${D.bg} 55%, ${D.bg2} 100%)`, fontFamily: FONT, padding: 84 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ ...logo }}><Wordmark fontSize={30} /></div>
        <div style={{ ...logo, fontFamily: MONO, fontSize: 17, color: D.faint, letterSpacing: 1 }}>SwissHacks 2026 · Ripple Challenge</div>
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ ...kick, fontFamily: MONO, fontSize: 20, fontWeight: 700, letterSpacing: 6, color: D.blue, textTransform: "uppercase", marginBottom: 22 }}>
          On-chain structured private credit
        </div>
        <div style={{ fontSize: 104, fontWeight: 800, letterSpacing: -3, color: D.ink, lineHeight: 1.02 }}>
          <div style={{ ...l1 }}>Mexican invoices,</div>
          <div style={{ ...l2 }}>structured into <span style={{ color: D.blue }}>institutional yield</span>.</div>
        </div>
        <div style={{ ...sub, fontSize: 25, color: D.muted, marginTop: 28, maxWidth: 1320, lineHeight: 1.45 }}>
          We originate trade receivables from Mexican exporters, then leverage them into a tranched
          credit product on XRPL — priced by risk data only an originator can see.
        </div>
        <div style={{ ...pills, display: "flex", gap: 14, marginTop: 40 }}>
          <Pill bg={D.greenSoft} fg={D.green} dot>Originate the asset</Pill>
          <Pill bg={D.blueSoft} fg={D.blue} dot>Leverage on XRPL</Pill>
          <Pill bg={D.amberSoft} fg={D.amber} dot>Price the risk</Pill>
        </div>
      </div>
    </AbsoluteFill>
  );
};
