import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { C, MONO } from "../theme";
import { useRise } from "../ui";
import { LScene } from "./frame";

const Box: React.FC<{ x: number; y: number; w?: number; label: string; tone: string; bg: string; o: number }> = ({
  x, y, w = 180, label, tone, bg, o,
}) => (
  <div style={{
    position: "absolute", left: x, top: y, width: w, opacity: o,
    background: bg, border: `2px solid ${tone}`, color: tone, borderRadius: 12,
    padding: "14px 0", textAlign: "center", fontFamily: MONO, fontSize: 19, fontWeight: 600,
  }}>
    {label}
  </div>
);

export const Reframe: React.FC = () => {
  const frame = useCurrentFrame();
  const left = useRise(16);
  const right = useRise(30);
  const cascade = interpolate(frame % 130, [44, 60, 76], [0, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <LScene eyebrow="The ladder · the core idea" title="Same leverage — opposite tail" center={false}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 44, marginTop: 18, flex: 1 }}>
        {/* Tower */}
        <div style={{ ...left, position: "relative", background: C.surface, border: `1px solid ${C.line}`, borderRadius: 24, padding: 34 }}>
          <div style={{ fontSize: 28, fontWeight: 700, color: C.loss }}>Re-hypothecation tower</div>
          <div style={{ fontSize: 18, color: C.muted, marginTop: 6 }}>serial — pledge the same asset again</div>
          {[0, 1, 2, 3, 4].map((i) => (
            <Box key={i} x={34 + i * 96} y={150 + i * 92} label={`invoice ${i + 1}`}
              tone={C.loss} bg={"#fdeaea"} o={left.opacity * (1 - cascade * (i / 5))} />
          ))}
          <div style={{ position: "absolute", left: 34, bottom: 34, fontFamily: MONO, fontSize: 17, color: C.loss, opacity: cascade }}>
            × one default cascades up the entire chain
          </div>
        </div>

        {/* Ladder / pool */}
        <div style={{ ...right, position: "relative", background: C.surface, border: `2px solid ${C.junior}`, borderRadius: 24, padding: 34 }}>
          <div style={{ fontSize: 28, fontWeight: 700, color: C.junior }}>The ladder · parallel pool</div>
          <div style={{ fontSize: 18, color: C.muted, marginTop: 6 }}>diversified — one book, ~50 names</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12, marginTop: 50 }}>
            {Array.from({ length: 50 }).map((_, i) => (
              <div key={i} style={{
                height: 44, borderRadius: 9, background: i === 27 ? C.holdbackBg : C.juniorBg,
                border: `2px solid ${i === 27 ? C.holdback : C.junior}`, opacity: right.opacity,
              }} />
            ))}
          </div>
          <div style={{ position: "absolute", left: 34, bottom: 34, fontFamily: MONO, fontSize: 17, color: C.junior }}>
            ✓ one default ≈ 1/50 of the book — absorbed by junior
          </div>
        </div>
      </div>

      <div style={{ ...useRise(48), textAlign: "center", padding: "26px 0 6px", fontFamily: MONO, fontSize: 24, color: C.ink2 }}>
        leverage = (senior + junior) / junior&nbsp;&nbsp;·&nbsp;&nbsp;risk routed to the structure, not a chain
      </div>
    </LScene>
  );
};
