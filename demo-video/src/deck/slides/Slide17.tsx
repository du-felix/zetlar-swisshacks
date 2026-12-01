import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, useReveal, usePop } from "../kit";

const ENTITIES = [
  { x: 0, name: "AMINA", tag: "licensed banking", body: "FINMA bank: client fiat, virtual IBANs, KYC/AML, RLUSD custody — the fiat ramp.", color: D.blue },
  { x: 530, name: "Senior LPs · vault", tag: "XLS-65 · the senior tranche", body: "Institutions / a DFI fund the protected senior tranche via the on-chain vault.", color: D.green },
  { x: 1060, name: "zetlar", tag: "originator · equity · GP", body: "Sourcing, SAT/RUG underwriting, the risk model, and the first-loss equity tranche.", color: D.navy },
];

const Card: React.FC<{ e: typeof ENTITIES[number]; delay: number }> = ({ e, delay }) => {
  const r = usePop(delay);
  return (
    <div style={{ ...r, position: "absolute", left: e.x, top: 0, width: 440, height: 210, background: D.surface, border: `1px solid ${D.line}`, borderTop: `3px solid ${e.color}`, borderRadius: 16, padding: 24, boxShadow: "0 20px 44px -32px rgba(16,28,46,0.4)" }}>
      <div style={{ fontSize: 26, fontWeight: 800, color: D.ink }}>{e.name}</div>
      <div style={{ fontFamily: MONO, fontSize: 14, color: e.color, marginTop: 4 }}>{e.tag}</div>
      <div style={{ fontSize: 16, color: D.muted, marginTop: 12, lineHeight: 1.45 }}>{e.body}</div>
    </div>
  );
};

export const Slide17: React.FC = () => {
  const draw = useReveal(20, 24);
  const spv = usePop(34);
  const W = 1500, H = 540;
  const targets = [650, 750, 850];
  const sources = [220, 750, 1280];
  return (
    <DeckFrame no="A7" kicker="Appendix · Structure" page={17}
      title={<>We don't <span style={{ color: D.blue }}>become a bank</span></>}
      subtitle="A tranched SPV on regulated rails — origination & underwriting are ours; the licence, custody and senior capital are partners'.">
      <div style={{ position: "relative", width: W, height: H, margin: "0 auto" }}>
        <svg width={W} height={H} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          {sources.map((sx, i) => {
            const d = `M ${sx} 210 C ${sx} 300, ${targets[i]} 300, ${targets[i]} 380`;
            const len = 260;
            return <path key={i} d={d} fill="none" stroke={D.line2} strokeWidth={2.5} strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />;
          })}
        </svg>
        {ENTITIES.map((e, i) => <Card key={i} e={e} delay={8 + i * 7} />)}
        <div style={{ ...spv, position: "absolute", left: 490, top: 380, width: 520, height: 130, background: D.navy, borderRadius: 16, padding: 24, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", boxShadow: "0 26px 50px -28px rgba(22,30,69,0.6)" }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: "#fff" }}>The SPV</div>
          <div style={{ fontFamily: MONO, fontSize: 15, color: "rgba(255,255,255,0.7)", marginTop: 6 }}>holds the receivables · issues the tranches</div>
        </div>
      </div>
    </DeckFrame>
  );
};
