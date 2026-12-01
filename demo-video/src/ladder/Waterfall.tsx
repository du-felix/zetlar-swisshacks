import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { C, MONO } from "../theme";
import { useRise, usePop } from "../ui";
import { LScene } from "./frame";

type Line = { label: string; amt: number; tone: string; note: string; sign: 1 | -1 };

const LINES: Line[] = [
  { label: "Gross spread income", amt: 15000, tone: C.ink, note: "500,000 × 18% × 60/360", sign: 1 },
  { label: "− Management fee", amt: 1666.67, tone: C.muted, note: "→ Zetlar", sign: -1 },
  { label: "− Senior coupon (capped)", amt: 6666.67, tone: C.senior, note: "400,000 × 10% × 60/360 → senior", sign: -1 },
  { label: "− Expected credit loss", amt: 3500, tone: C.loss, note: "500,000 × 1% × LGD 0.70", sign: -1 },
];
const RESIDUAL = 3166.66;
const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const Row: React.FC<{ line: Line; delay: number }> = ({ line, delay }) => {
  const r = useRise(delay, 14);
  return (
    <div style={{
      ...r, display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "22px 28px", borderRadius: 16, background: C.surface, border: `1px solid ${C.line}`,
    }}>
      <div>
        <div style={{ fontSize: 27, fontWeight: 600, color: line.tone === C.muted ? C.ink : line.tone }}>{line.label}</div>
        <div style={{ fontFamily: MONO, fontSize: 16, color: C.muted, marginTop: 4 }}>{line.note}</div>
      </div>
      <div style={{ fontFamily: MONO, fontSize: 34, fontWeight: 700, color: line.sign > 0 ? C.ink : C.loss }}>
        {line.sign > 0 ? "" : "−"}{money(line.amt)}
      </div>
    </div>
  );
};

export const Waterfall: React.FC = () => {
  const frame = useCurrentFrame();
  const resCard = usePop(78);
  const tranches = usePop(96);
  const stages = [15000, 13333.33, 6666.66, 3166.66];
  const stageIdx = Math.min(3, Math.max(0, Math.floor((frame - 22) / 16)));
  const barW = interpolate(stages[stageIdx], [0, 15000], [0, 100]);

  return (
    <LScene eyebrow="The waterfall · one 60-day cycle" title="Where every dollar of spread goes">
      <div style={{ display: "grid", gridTemplateColumns: "1.35fr 1fr", gap: 40 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {LINES.map((l, i) => <Row key={l.label} line={l} delay={14 + i * 16} />)}
          <div style={{ marginTop: 8 }}>
            <div style={{ height: 20, background: C.panel2, borderRadius: 999, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${barW}%`, background: `linear-gradient(90deg, ${C.junior}, ${C.mintDeep})`, borderRadius: 999 }} />
            </div>
            <div style={{ fontFamily: MONO, fontSize: 15, color: C.muted, marginTop: 8 }}>remaining of the gross spread → junior</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22, justifyContent: "center" }}>
          <div style={{ ...resCard, background: C.juniorBg, border: `2.5px solid ${C.junior}`, borderRadius: 22, padding: 32 }}>
            <div style={{ fontSize: 16, color: C.junior, textTransform: "uppercase", letterSpacing: 1.2, fontWeight: 700 }}>= Junior residual (uncapped)</div>
            <div style={{ fontFamily: MONO, fontSize: 64, fontWeight: 700, color: C.ink, marginTop: 8 }}>{money(RESIDUAL)}</div>
            <div style={{ fontFamily: MONO, fontSize: 18, color: C.ink2, marginTop: 6 }}>3.17% / cycle on $100k equity</div>
          </div>
          <div style={{ ...tranches, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            <div style={{ background: C.surface, border: `2.5px solid ${C.senior}`, borderRadius: 18, padding: 24, textAlign: "center" }}>
              <div style={{ fontSize: 14, color: C.muted, textTransform: "uppercase", letterSpacing: 1 }}>Senior APR</div>
              <div style={{ fontFamily: MONO, fontSize: 52, fontWeight: 700, color: C.senior }}>10%</div>
              <div style={{ fontSize: 14, color: C.muted }}>capped · protected</div>
            </div>
            <div style={{ background: C.surface, border: `2.5px solid ${C.junior}`, borderRadius: 18, padding: 24, textAlign: "center" }}>
              <div style={{ fontSize: 14, color: C.muted, textTransform: "uppercase", letterSpacing: 1 }}>Junior APR</div>
              <div style={{ fontFamily: MONO, fontSize: 52, fontWeight: 700, color: C.junior }}>~19%</div>
              <div style={{ fontSize: 14, color: C.muted }}>levered · uncapped</div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ ...useRise(110), marginTop: 36, textAlign: "center", fontFamily: MONO, fontSize: 19, color: C.ink2 }}>
        positive-carry guard: leverage adds value only while gross 18% &gt; senior 10% + fee 2%
      </div>
    </LScene>
  );
};
