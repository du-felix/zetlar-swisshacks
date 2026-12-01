import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { C, MONO } from "../theme";
import { useRise } from "../ui";
import { LScene } from "./frame";

const Node: React.FC<{
  x: number; y: number; w: number; h: number; tone: string; bg: string;
  title: string; sub: string; big?: string; o: number;
}> = ({ x, y, w, h, tone, bg, title, sub, big, o }) => (
  <div style={{
    position: "absolute", left: x, top: y, width: w, height: h, opacity: o,
    background: bg, border: `2.5px solid ${tone}`, borderRadius: 18, padding: 22,
    display: "flex", flexDirection: "column", justifyContent: "center",
  }}>
    <div style={{ fontSize: 24, fontWeight: 700, color: tone }}>{title}</div>
    {big && <div style={{ fontFamily: MONO, fontSize: 38, fontWeight: 700, color: C.ink, marginTop: 6 }}>{big}</div>}
    <div style={{ fontSize: 17, color: C.ink2, marginTop: 6, lineHeight: 1.4 }}>{sub}</div>
  </div>
);

const Arrow: React.FC<{ d: string; tone: string; appear: number; label?: string; lx?: number; ly?: number }> = ({
  d, tone, appear, label, lx, ly,
}) => {
  const frame = useCurrentFrame();
  const dash = -(frame * 3) % 24;
  const o = interpolate(frame, [appear, appear + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <g opacity={o}>
      <path d={d} stroke={tone} strokeWidth={3.5} fill="none" strokeDasharray="11 7" strokeDashoffset={dash} markerEnd={`url(#ah-${tone.replace("#", "")})`} />
      {label && <text x={lx} y={ly} fill={tone} fontFamily="monospace" fontSize={17} fontWeight={700}>{label}</text>}
    </g>
  );
};

export const Flow: React.FC = () => {
  const tones = [C.junior, C.senior, C.ink];
  return (
    <LScene eyebrow="The flow · lend → cap → borrow" title="How the money is put to work">
      <div style={{ position: "relative", height: 800, width: "100%" }}>
        <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }}>
          <defs>
            {tones.map((t) => (
              <marker key={t} id={`ah-${t.replace("#", "")}`} markerWidth="10" markerHeight="10" refX="7" refY="3" orient="auto">
                <path d="M0,0 L7,3 L0,6 Z" fill={t} />
              </marker>
            ))}
          </defs>
          <Arrow d="M 360 150 L 700 280" tone={C.junior} appear={26} label="deposit USD" lx={420} ly={195} />
          <Arrow d="M 360 620 L 700 470" tone={C.senior} appear={34} label="deposit USD" lx={420} ly={620} />
          <Arrow d="M 1010 370 L 1320 370" tone={C.ink} appear={66} label="originate ~50 loans" lx={1018} ly={345} />
        </svg>

        <Node x={120} y={80} w={280} h={150} tone={C.junior} bg={C.juniorBg} o={useRise(16).opacity}
          title="Junior LP" big="$100,000" sub="first-loss equity" />
        <Node x={120} y={560} w={280} h={150} tone={C.senior} bg={C.seniorBg} o={useRise(22).opacity}
          title="Senior LP" big="$400,000" sub="protected debt" />

        <Node x={700} y={210} w={310} h={170} tone={C.junior} bg={C.surface} o={useRise(40).opacity}
          title="XLS-66 cover" sub="junior USD becomes the on-chain first-loss buffer · JUNIOR MPT minted (XLS-33)" />
        <Node x={700} y={430} w={310} h={150} tone={C.senior} bg={C.surface} o={useRise(48).opacity}
          title="XLS-65 vault" sub="senior USD deposited · vault-share MPT held" />

        <div style={{ position: "absolute", left: 700, top: 620, width: 310, opacity: useRise(56).opacity,
          fontFamily: MONO, fontSize: 16, color: C.holdback, textAlign: "center", lineHeight: 1.5 }}>
          cap · cover_rate_min 25% ⇒ debt ≤ 4× cover ⇒ leverage capped at 5×, by the protocol
        </div>

        <Node x={1320} y={210} w={340} h={300} tone={C.ink} bg={C.surface} o={useRise(66).opacity}
          title="The book · $500,000" sub="~50 parallel invoices · 90% advance · ~60-day tenor · each receivable tokenized (MPT)" />
        <div style={{ position: "absolute", left: 1344, top: 430, width: 292, display: "grid", gridTemplateColumns: "repeat(10,1fr)", gap: 5, opacity: useRise(76).opacity }}>
          {Array.from({ length: 50 }).map((_, i) => (
            <div key={i} style={{ height: 13, borderRadius: 3, background: C.junior, opacity: 0.5 + (i % 5) * 0.1 }} />
          ))}
        </div>
      </div>
    </LScene>
  );
};
