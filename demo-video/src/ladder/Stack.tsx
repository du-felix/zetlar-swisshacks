import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, MONO } from "../theme";
import { useRise, usePop, useCount, fmt } from "../ui";
import { LScene } from "./frame";

const Rung: React.FC<{
  delay: number; title: string; who: string; tone: string; bg: string;
  amount: string; ret: string; loss: string; h: number;
}> = ({ delay, title, who, tone, bg, amount, ret, loss, h }) => {
  const r = usePop(delay);
  return (
    <div style={{
      ...r, transformOrigin: "center", background: bg, border: `2.5px solid ${tone}`,
      borderRadius: 18, padding: "0 34px", height: h, display: "flex", alignItems: "center",
      justifyContent: "space-between", gap: 24,
    }}>
      <div>
        <div style={{ fontSize: 30, fontWeight: 700, color: tone }}>{title}</div>
        <div style={{ fontSize: 18, color: C.ink2, marginTop: 4 }}>{who}</div>
      </div>
      <div style={{ display: "flex", gap: 46, alignItems: "center" }}>
        {[["capital", amount, C.ink], ["return", ret, tone], ["absorbs loss", loss, C.ink2]].map(([k, v, col]) => (
          <div key={k} style={{ textAlign: "right", minWidth: k === "absorbs loss" ? 160 : 130 }}>
            <div style={{ fontSize: 13, color: C.muted, textTransform: "uppercase", letterSpacing: 1 }}>{k}</div>
            <div style={{ fontFamily: k === "absorbs loss" ? undefined : MONO, fontSize: k === "absorbs loss" ? 21 : 30, fontWeight: 700, color: col as string, marginTop: 4 }}>{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const Stack: React.FC = () => {
  const frame = useCurrentFrame();
  const lev = useCount(5, 70, 30);
  const arrowO = interpolate(frame, [56, 72], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <LScene eyebrow="The capital stack · loss absorbed bottom-up" title="Three rungs, one waterfall">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 36, alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <Rung delay={10} title="Senior · protected" who="Banks & treasuries · XLS-65 vault share"
            tone={C.senior} bg={C.seniorBg} amount="$400,000" ret="10% APR" loss="last" h={170} />
          <Rung delay={20} title="Junior · equity" who="On-chain LPs · JUNIOR MPT = XLS-66 cover"
            tone={C.junior} bg={C.juniorBg} amount="$100,000" ret="~19% APR" loss="second (pool)" h={170} />
          <Rung delay={30} title="Exporter holdback" who="Advance 90% · hold 10%"
            tone={C.holdback} bg={C.holdbackBg} amount="10% / invoice" ret="—" loss="first (per invoice)" h={130} />
        </div>

        <div style={{ ...usePop(64), textAlign: "center", background: C.surface, border: `2.5px solid ${C.ink}`, borderRadius: 22, padding: 34 }}>
          <div style={{ fontSize: 15, color: C.muted, textTransform: "uppercase", letterSpacing: 1.2 }}>leverage</div>
          <div style={{ fontFamily: MONO, fontSize: 96, fontWeight: 700, color: C.ink, lineHeight: 1.05 }}>{fmt(lev)}×</div>
          <div style={{ fontFamily: MONO, fontSize: 16, color: C.ink2, marginTop: 8 }}>(400k + 100k) / 100k</div>
          <div style={{ marginTop: 18, fontSize: 16, color: C.muted, lineHeight: 1.55, opacity: arrowO }}>
            Book = <b style={{ color: C.ink }}>$500,000</b> across ~50 names. Cap enforced on-ledger by{" "}
            <span style={{ fontFamily: MONO }}>cover_rate_min 25%</span>.
          </div>
        </div>
      </div>

      <div style={{ ...useRise(40), marginTop: 40, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 28 }}>
        <div style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: 22 }}>
          <div style={{ fontSize: 14, color: C.junior, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>↓ Income flows down</div>
          <div style={{ fontSize: 18, color: C.ink2, marginTop: 6 }}>spread → fee → senior coupon → losses → <b>junior keeps the rest</b></div>
        </div>
        <div style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: 22 }}>
          <div style={{ fontSize: 14, color: C.loss, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>↑ Losses climb up</div>
          <div style={{ fontSize: 18, color: C.ink2, marginTop: 6 }}>holdback → junior equity → senior coupon → senior principal</div>
        </div>
      </div>
    </LScene>
  );
};
