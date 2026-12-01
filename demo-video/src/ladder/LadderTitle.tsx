import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, FONT, MONO } from "../theme";
import { useRise, usePop } from "../ui";
import { ZetlarMark } from "../components/Logo";

export const LadderTitle: React.FC = () => {
  const frame = useCurrentFrame();
  const mark = usePop(4);
  const word = useRise(16);
  const sub = useRise(28);
  const line = interpolate(frame, [24, 48], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{
      background: `radial-gradient(120% 120% at 50% 0%, #ffffff 0%, ${C.bg} 60%)`,
      alignItems: "center", justifyContent: "center", fontFamily: FONT,
    }}>
      <div style={{ ...mark, borderRadius: 22, boxShadow: "0 26px 56px -22px rgba(12,14,11,0.55)" }}>
        <ZetlarMark size={96} radius={22} />
      </div>
      <div style={{ ...word, marginTop: 30, fontSize: 82, fontWeight: 700, letterSpacing: -2, color: C.ink }}>
        The yield ladder
      </div>
      <div style={{ marginTop: 14, height: 2, width: 520 * line, background: `linear-gradient(90deg, transparent, ${C.mint}, transparent)` }} />
      <div style={{ ...sub, marginTop: 24, display: "flex", gap: 40, fontFamily: MONO, fontSize: 24 }}>
        <span style={{ color: C.senior }}>senior · 10% protected</span>
        <span style={{ color: C.muted }}>+</span>
        <span style={{ color: C.junior }}>junior · ~19% levered</span>
      </div>
      <div style={{ ...useRise(40), marginTop: 18, fontSize: 22, color: C.ink2 }}>
        How a tranched book lends, borrows, and compounds — built on XLS-65 / 66 / 33
      </div>
    </AbsoluteFill>
  );
};
