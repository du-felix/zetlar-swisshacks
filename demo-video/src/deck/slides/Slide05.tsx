import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Pill, useRise, usePop, useReveal } from "../kit";

const STEPS = [
  { t: "Senior vault", s: "XLS-65 · institutional capital earns the funding rate" },
  { t: "Buy receivable", s: "CFDI-verified · tokenized" },
  { t: "Pledge collateral", s: "MPToken + escrow" },
  { t: "Borrow", s: "XLS-66 → buy the next" },
];

const Loop: React.FC = () => {
  const cx = 300, cy = 300, R = 210;
  const draw = useReveal(14, 50);
  const C = 2 * Math.PI * R;
  const pos = (i: number) => {
    const a = (i / 4) * 360 - 90;
    const r = (a * Math.PI) / 180;
    return { x: cx + R * Math.cos(r), y: cy + R * Math.sin(r) };
  };
  return (
    <svg width={600} height={600}>
      <circle cx={cx} cy={cy} r={R} fill="none" stroke={D.line2} strokeWidth={2} />
      <circle cx={cx} cy={cy} r={R} fill="none" stroke={D.blue} strokeWidth={6} strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - draw)} transform={`rotate(-90 ${cx} ${cy})`} />
      <text x={cx} y={cy - 8} textAnchor="middle" fontFamily="monospace" fontSize={26} fontWeight={700} fill={D.ink}>1 loop</text>
      <text x={cx} y={cy + 26} textAnchor="middle" fontFamily="monospace" fontSize={20} fill={D.muted}>= 1 rung</text>
      {STEPS.map((s, i) => {
        const p = pos(i);
        const on = draw > i / 4;
        return (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={26} fill={on ? D.blue : D.surface} stroke={D.blue} strokeWidth={2.5} />
            <text x={p.x} y={p.y + 7} textAnchor="middle" fontFamily="monospace" fontSize={22} fontWeight={700} fill={on ? "#fff" : D.blue}>{i + 1}</text>
          </g>
        );
      })}
    </svg>
  );
};

export const Slide05: React.FC = () => (
  <DeckFrame no="04" kicker="The engine · on XRPL" page={5}
    title={<>Every rung is a <span style={{ color: D.blue }}>real on-ledger loan</span></>}
    subtitle="The re-hypothecation loop runs on XRPL's DeFi primitives — a vault for the senior capital, a lending protocol for the leverage, the tokenized invoice as collateral. Transparent and auditable, rung by rung.">
    <div style={{ display: "grid", gridTemplateColumns: "600px 1fr", gap: 40, alignItems: "center" }}>
      <Loop />
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ ...usePop(8), display: "flex", gap: 12, marginBottom: 6 }}>
          <Pill bg={D.blueSoft} fg={D.blue} dot>≈6× leverage</Pill>
          <Pill bg={D.greenSoft} fg={D.green} dot>1 loop = 1 rung</Pill>
        </div>
        {STEPS.map((s, i) => (
          <div key={i} style={{ ...useRise(18 + i * 8, 18), display: "flex", gap: 16, alignItems: "center", background: D.surface, border: `1px solid ${D.line}`, borderRadius: 14, padding: "16px 20px" }}>
            <div style={{ width: 38, height: 38, borderRadius: 999, background: D.blue, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: MONO, fontWeight: 700, fontSize: 18, flexShrink: 0 }}>{i + 1}</div>
            <div>
              <div style={{ fontSize: 21, fontWeight: 700, color: D.ink }}>{s.t}</div>
              <div style={{ fontSize: 15, color: D.muted, marginTop: 2 }}>{s.s}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  </DeckFrame>
);
