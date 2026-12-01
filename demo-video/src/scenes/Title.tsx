import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Z, FONT } from "../theme";
import { useRise, usePop } from "../ui";
import { ZetlarMark, Wordmark } from "../components/Logo";

export const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const mark = usePop(4);
  const word = useRise(14);
  const slogan = useRise(26);
  const sub = useRise(40);
  const line = interpolate(frame, [22, 46], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{
      background: `radial-gradient(120% 120% at 50% 0%, #ffffff 0%, ${Z.base} 62%)`,
      alignItems: "center", justifyContent: "center", fontFamily: FONT,
    }}>
      <div style={{ ...mark, borderRadius: 26, boxShadow: "0 30px 60px -22px rgba(22,30,69,0.55)" }}>
        <ZetlarMark size={108} radius={30} />
      </div>

      <div style={{ ...word, marginTop: 30 }}>
        <Wordmark fontSize={64} />
      </div>

      <div style={{ marginTop: 22, height: 2, width: 520 * line, background: `linear-gradient(90deg, transparent, ${Z.blue}, transparent)` }} />

      <div style={{ ...slogan, marginTop: 30, fontSize: 76, fontWeight: 800, letterSpacing: -2, color: Z.ink, textAlign: "center" }}>
        Why wait <span style={{ color: Z.blue }}>90 days</span> to settle?
      </div>

      <div style={{ ...sub, marginTop: 22, fontSize: 27, color: Z.muted, fontWeight: 500, textAlign: "center", maxWidth: 1000 }}>
        Receivables financed and settled on-chain — in minutes, not quarters.
      </div>
    </AbsoluteFill>
  );
};
