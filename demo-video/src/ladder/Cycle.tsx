import React from "react";
import { useCurrentFrame } from "remotion";
import { C, MONO } from "../theme";
import { useRise, useCount, fmt } from "../ui";
import { LScene } from "./frame";

export const Cycle: React.FC = () => {
  const frame = useCurrentFrame();
  const R = 230;
  const cx = 380, cy = 410;
  const ang = (frame * 4) % 360;
  const rad = (ang - 90) * (Math.PI / 180);
  const dx = cx + R * Math.cos(rad);
  const dy = cy + R * Math.sin(rad);
  const done = Math.min(6, Math.floor((frame - 20) / 22));
  const apy = useCount(20.6, 120, 40);
  const apr = useCount(19, 80, 30);
  const nodes = ["lend", "advance", "buyer pays", "repaid", "free", "redeploy"];

  return (
    <LScene eyebrow="The cycle · velocity × spread × leverage" title="Short tenor → capital recycles → it compounds">
      <div style={{ display: "grid", gridTemplateColumns: "780px 1fr", gap: 30, alignItems: "center" }}>
        <svg width="780" height="820">
          <circle cx={cx} cy={cy} r={R} fill="none" stroke={C.line} strokeWidth={2} />
          <circle cx={cx} cy={cy} r={R} fill="none" stroke={C.junior} strokeWidth={7}
            strokeDasharray={`${2 * Math.PI * R}`} strokeDashoffset={`${2 * Math.PI * R * (1 - Math.min(1, (frame % 132) / 132))}`}
            transform={`rotate(-90 ${cx} ${cy})`} strokeLinecap="round" opacity={0.5} />
          {nodes.map((n, i) => {
            const a = (i / nodes.length) * 360 - 90;
            const rr = a * (Math.PI / 180);
            const x = cx + R * Math.cos(rr), y = cy + R * Math.sin(rr);
            const on = i <= (done % 7);
            return (
              <g key={n}>
                <circle cx={x} cy={y} r={14} fill={on ? C.junior : C.surface} stroke={C.junior} strokeWidth={2.5} />
                <text x={x} y={y - 26} textAnchor="middle" fontFamily="system-ui" fontSize={20} fontWeight={600} fill={C.ink2}>{n}</text>
              </g>
            );
          })}
          <circle cx={dx} cy={dy} r={12} fill={C.mintDeep} />
          <text x={cx} y={cy - 14} textAnchor="middle" fontFamily="monospace" fontSize={30} fontWeight={700} fill={C.ink}>~60 days</text>
          <text x={cx} y={cy + 20} textAnchor="middle" fontFamily="system-ui" fontSize={20} fill={C.muted}>one book</text>
          <text x={cx} y={cy + 54} textAnchor="middle" fontFamily="monospace" fontSize={22} fontWeight={700} fill={C.junior}>+3.17% / cycle</text>
        </svg>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ ...useRise(60), background: C.surface, border: `1px solid ${C.line}`, borderRadius: 20, padding: 30 }}>
            <div style={{ fontSize: 22, color: C.ink2, lineHeight: 1.55 }}>
              6 cycles a year (360 / 60). Each time a buyer pays, the freed capital is
              <b style={{ color: C.junior }}> redeployed</b> into the next batch — the spread is
              captured again, while the senior coupon stays fixed.
            </div>
            <div style={{ fontFamily: MONO, fontSize: 19, color: C.muted, marginTop: 18 }}>
              junior_apy = (1 + 0.0317)<sup>6</sup> − 1
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            <div style={{ ...useRise(80), background: C.surface, border: `2.5px solid ${C.junior}`, borderRadius: 18, padding: 26, textAlign: "center" }}>
              <div style={{ fontSize: 14, color: C.muted, textTransform: "uppercase", letterSpacing: 1 }}>Junior APR</div>
              <div style={{ fontFamily: MONO, fontSize: 60, fontWeight: 700, color: C.junior }}>{fmt(apr)}%</div>
              <div style={{ fontSize: 14, color: C.muted }}>simple</div>
            </div>
            <div style={{ ...useRise(96), background: C.juniorBg, border: `2.5px solid ${C.mintDeep}`, borderRadius: 18, padding: 26, textAlign: "center" }}>
              <div style={{ fontSize: 14, color: C.muted, textTransform: "uppercase", letterSpacing: 1 }}>Junior APY</div>
              <div style={{ fontFamily: MONO, fontSize: 60, fontWeight: 700, color: C.mintDeep }}>{fmt(apy, 1)}%</div>
              <div style={{ fontSize: 14, color: C.muted }}>compounded</div>
            </div>
          </div>
        </div>
      </div>
    </LScene>
  );
};
