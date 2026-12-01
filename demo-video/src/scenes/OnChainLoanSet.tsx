import React from "react";
import { AbsoluteFill, Img, staticFile, interpolate, useCurrentFrame } from "remotion";
import { D, FONT, MONO } from "../theme";
import { Num, useRise, usePop, useReveal } from "../deck/kit";

const URL = "devnet.xrpl.org/transactions/17B789BF…1137922";
const HASH = "17B789BFAE4F07BB6121C116587A2BBB1B35E4CC3FCEAF75CE9357DEE1137922";

const Row: React.FC<{ k: string; v: React.ReactNode; delay: number }> = ({ k, v, delay }) => {
  const r = useRise(delay, 12);
  return (
    <div style={{ ...r, display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "13px 0", borderBottom: "1px solid rgba(255,255,255,0.10)" }}>
      <span style={{ fontSize: 16, color: "rgba(255,255,255,0.55)" }}>{k}</span>
      <span style={{ fontFamily: MONO, fontSize: 19, fontWeight: 700, color: "#fff" }}>{v}</span>
    </div>
  );
};

export const OnChainLoanSet: React.FC = () => {
  const frame = useCurrentFrame();
  const head = useRise(2);
  const shot = usePop(10);
  const glow = useReveal(8, 40);
  const pulse = 0.5 + 0.5 * Math.sin(frame / 7);

  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 130% at 78% 8%, #1b2552 0%, ${D.navy} 45%, #0a0f28 100%)`, fontFamily: FONT, padding: "54px 80px" }}>
      <div style={{ ...head, textAlign: "center" }}>
        <div style={{ fontFamily: MONO, fontSize: 16, fontWeight: 700, letterSpacing: 4, color: D.blue2, textTransform: "uppercase" }}>On-chain proof · XRPL Devnet</div>
        <div style={{ fontSize: 50, fontWeight: 800, color: "#fff", marginTop: 10, letterSpacing: -1.2 }}>
          The advance, <span style={{ color: D.blue2 }}>settled on-ledger</span>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1240px 1fr", gap: 40, marginTop: 34, alignItems: "center" }}>
        {/* explorer screenshot in a sleek frame */}
        <div style={{ ...shot, borderRadius: 16, overflow: "hidden", border: "1px solid rgba(255,255,255,0.12)", boxShadow: `0 50px 120px -40px rgba(58,83,224,${0.55 * glow}), 0 30px 60px -30px rgba(0,0,0,0.6)` }}>
          <div style={{ height: 42, background: "#0a0e1f", display: "flex", alignItems: "center", padding: "0 14px", gap: 10, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            <div style={{ display: "flex", gap: 7 }}>{["#ff5f57", "#febc2e", "#28c840"].map((c) => <span key={c} style={{ width: 12, height: 12, borderRadius: 999, background: c }} />)}</div>
            <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
              <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: 8, padding: "5px 16px", minWidth: 440, textAlign: "center", fontFamily: MONO, fontSize: 13, color: "rgba(255,255,255,0.7)" }}>{URL}</div>
            </div>
            <div style={{ width: 44 }} />
          </div>
          <Img src={staticFile("loanset-devnet.png")} style={{ width: 1240, display: "block" }} />
        </div>

        {/* stat callout */}
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ ...usePop(8), display: "inline-flex", alignSelf: "flex-start", alignItems: "center", gap: 9, background: "rgba(47,157,93,0.16)", border: "1px solid rgba(47,157,93,0.4)", borderRadius: 999, padding: "8px 16px", marginBottom: 16 }}>
            <span style={{ width: 9, height: 9, borderRadius: 999, background: "#3ee08f", opacity: pulse }} />
            <span style={{ fontFamily: MONO, fontSize: 15, fontWeight: 700, color: "#7ff0b6" }}>tesSUCCESS · validated</span>
          </div>
          <Row k="Type" v="LoanSet · XLS-66" delay={16} />
          <Row k="Principal" v={<Num to={182457} prefix="$" delay={20} dur={46} style={{ color: "#fff" }} />} delay={20} />
          <Row k="Interest rate" v="10.000%" delay={26} />
          <Row k="Payment interval" v="30 days" delay={32} />
          <Row k="Ledger index" v={<Num to={2999603} delay={36} dur={46} style={{ color: "#fff" }} />} delay={36} />
          <div style={{ ...useRise(46, 10), marginTop: 18 }}>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.45)", textTransform: "uppercase", letterSpacing: 1.4 }}>Transaction hash</div>
            <div style={{ fontFamily: MONO, fontSize: 13.5, color: D.blue2, wordBreak: "break-all", marginTop: 6, lineHeight: 1.5 }}>{HASH}</div>
          </div>
          <div style={{ ...useRise(54, 10), fontSize: 16, color: "rgba(255,255,255,0.66)", marginTop: 16, lineHeight: 1.5 }}>
            A real, verifiable XLS-66 loan — drawn from the lender pool and settled on-ledger.
          </div>
          <div style={{ ...useRise(62, 8), fontSize: 13, color: "rgba(255,255,255,0.4)", marginTop: 8 }}>
            (our autonomous agents can originate these automatically)
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
