import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, FONT, MONO } from "../theme";
import { Card, Eyebrow, Pill, useRise, usePop, useCount, fmt } from "../ui";

const Kpi: React.FC<{
  label: string;
  value: string;
  sub: string;
  accent: string;
  delay: number;
}> = ({ label, value, sub, accent, delay }) => {
  const r = useRise(delay);
  return (
    <Card style={{ ...r, padding: 24 }}>
      <Eyebrow>{label}</Eyebrow>
      <div
        style={{
          fontFamily: MONO,
          fontSize: 40,
          fontWeight: 600,
          color: accent,
          marginTop: 10,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 16, color: C.muted, marginTop: 6 }}>{sub}</div>
    </Card>
  );
};

const FeedRow: React.FC<{ delay: number; kind: string; amt: string; color: string }> = ({
  delay,
  kind,
  amt,
  color,
}) => {
  const r = useRise(delay, 12);
  return (
    <div
      style={{
        ...r,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "13px 4px",
        borderBottom: `1px solid ${C.line}`,
        fontFamily: FONT,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ width: 9, height: 9, borderRadius: 999, background: color }} />
        <span style={{ fontSize: 18, color: C.ink2, fontWeight: 500 }}>{kind}</span>
      </div>
      <span style={{ fontFamily: MONO, fontSize: 18, color: C.ink, fontVariantNumeric: "tabular-nums" }}>
        {amt}
      </span>
    </div>
  );
};

export const Dashboard: React.FC = () => {
  const frame = useCurrentFrame();
  const head = useRise(2);
  const hero = usePop(8);
  const deployed = useCount(2.41, 18, 38);
  const util = useCount(63, 24, 40);
  const utilBar = interpolate(frame, [24, 64], [0, 0.63], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, padding: "70px 90px" }}>
      <div style={{ ...head, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <Eyebrow>Capital cockpit</Eyebrow>
          <div style={{ fontSize: 46, fontWeight: 700, color: C.ink, marginTop: 8, letterSpacing: -1 }}>
            Deployment & corridor pulse
          </div>
        </div>
        <Pill bg={C.mintBg} fg={C.mintDeep} dot>
          on-chain · live
        </Pill>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 26, marginTop: 36 }}>
        <Card style={{ ...hero, padding: 34 }}>
          <Eyebrow>Capital deployed</Eyebrow>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 84,
              fontWeight: 600,
              color: C.ink,
              marginTop: 6,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            ${fmt(deployed, 2)}M
          </div>
          <div style={{ fontSize: 18, color: C.muted, marginTop: 4 }}>
            Across 34 live advances · $4.0M facility
          </div>

          <div style={{ marginTop: 30 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 16, color: C.muted }}>Facility utilization</span>
              <span style={{ fontFamily: MONO, fontSize: 16, color: C.ink }}>{fmt(util)}%</span>
            </div>
            <div style={{ height: 14, background: C.panel2, borderRadius: 999, overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${utilBar * 100}%`,
                  background: `linear-gradient(90deg, ${C.mint}, ${C.mintDeep})`,
                  borderRadius: 999,
                }}
              />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 30 }}>
            <Kpi label="Weighted avg yield" value="11.4%" sub="net of cost of capital" accent={C.mint} delay={30} />
            <Kpi label="Avg time-to-cash" value="3 min" sub="submit → funded" accent={C.blue} delay={36} />
          </div>
        </Card>

        <Card style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 10, height: 10, borderRadius: 999, background: C.mint }} />
            <Eyebrow color={C.ink2}>Corridor pulse · RLUSD ⇄ MXN</Eyebrow>
          </div>
          <div style={{ marginTop: 10 }}>
            <FeedRow delay={20} kind="advance · INV-2041" amt="+48,500 RLUSD" color={C.mint} />
            <FeedRow delay={28} kind="fx swap · AMM" amt="873,000 MXN" color={C.blue} />
            <FeedRow delay={36} kind="settlement · INV-2038" amt="+31,200 RLUSD" color={C.mint} />
            <FeedRow delay={44} kind="advance · INV-2043" amt="+12,750 RLUSD" color={C.mint} />
            <FeedRow delay={52} kind="repaid · pool" amt="+62,400 RLUSD" color={C.blue} />
          </div>
        </Card>
      </div>
    </AbsoluteFill>
  );
};
