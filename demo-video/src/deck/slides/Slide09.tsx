import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card } from "../kit";

const ASKS = [
  { h: "Rails & standards", k: "production access", s: "RLUSD + MXNB liquidity, and the XLS-65 / XLS-66 standards as they reach mainnet — the rail this product runs on." },
  { h: "An XRPL Grant", k: "non-dilutive capital", s: "Funds the Devnet→pilot bridge: the first originated tower and our first senior LPs." },
  { h: "Senior capital & intros", k: "anchor the tranche", s: "Ripple Prime / a DFI to anchor the senior tranche; Bitso + AMINA as rail and custody partners." },
];

export const Slide09: React.FC = () => (
  <DeckFrame no="08" kicker="The ask" page={9}
    title={<>We're building this — <span style={{ color: D.blue }}>with Ripple</span></>}
    subtitle="From a validated model to a live, funded credit vehicle on the corridor. Three things from you get us there.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 26 }}>
      {ASKS.map((a, i) => (
        <Card key={a.h} delay={12 + i * 9} accent={D.blue} pad={32} style={{ display: "flex", flexDirection: "column", minHeight: 340 }}>
          <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 44, height: 44, borderRadius: 12, background: D.blueSoft, color: D.blue, fontFamily: MONO, fontWeight: 800, fontSize: 22 }}>{i + 1}</div>
          <div style={{ fontSize: 28, fontWeight: 800, color: D.ink, marginTop: 22 }}>{a.h}</div>
          <div style={{ fontFamily: MONO, fontSize: 15, color: D.blue, marginTop: 6, letterSpacing: 1 }}>{a.k}</div>
          <div style={{ fontSize: 18, color: D.muted, marginTop: 16, lineHeight: 1.5 }}>{a.s}</div>
        </Card>
      ))}
    </div>
  </DeckFrame>
);
