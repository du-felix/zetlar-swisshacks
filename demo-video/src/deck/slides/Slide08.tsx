import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card } from "../kit";

const CONTROLS = [
  { n: "01", t: "Leverage covenant", s: "A hard max-leverage cap set below the knee where ruin goes vertical. The single most important control." },
  { n: "02", t: "First-loss equity", s: "Our equity absorbs losses before a dollar of senior (institutional) capital is touched." },
  { n: "03", t: "Skin in the game", s: "Issuer holdback absorbs the first slice of every default — originators keep real exposure." },
  { n: "04", t: "Diversification", s: "Concentration caps across buyers and corridors keep correlation — the silent killer — in check." },
];

export const Slide08: React.FC = () => (
  <DeckFrame no="07" kicker="Why we don't blow up" page={8}
    title={<>Discipline is the moat — <span style={{ color: D.blue }}>not size</span></>}
    subtitle="The same leverage that hands you the upside manufactures the wipeout. Our model is honest about that, so we engineer against it — four controls, by design.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr", gap: 24 }}>
      {CONTROLS.map((c, i) => (
        <Card key={c.n} delay={10 + i * 8} accent={D.blue} pad={30} style={{ display: "flex", gap: 22, alignItems: "flex-start" }}>
          <div style={{ fontFamily: MONO, fontSize: 56, fontWeight: 800, color: D.blue, opacity: 0.32, lineHeight: 1 }}>{c.n}</div>
          <div>
            <div style={{ fontSize: 27, fontWeight: 800, color: D.ink }}>{c.t}</div>
            <div style={{ fontSize: 18, color: D.muted, marginTop: 10, lineHeight: 1.5 }}>{c.s}</div>
          </div>
        </Card>
      ))}
    </div>
  </DeckFrame>
);
