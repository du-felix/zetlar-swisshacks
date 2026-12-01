import React from "react";
import { AbsoluteFill } from "remotion";
import { C, FONT } from "../theme";
import { Eyebrow, useRise } from "../ui";

// Full-bleed ladder scene: fixed header band, then a main area that fills the rest
// of the 1080px canvas and centers its (large) content vertically.
export const LScene: React.FC<
  React.PropsWithChildren<{ eyebrow: string; title: string; center?: boolean }>
> = ({ eyebrow, title, center = true, children }) => {
  const head = useRise(2);
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, padding: "52px 96px", display: "flex", flexDirection: "column" }}>
      <div style={{ ...head }}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <div style={{ fontSize: 52, fontWeight: 700, color: C.ink, marginTop: 8, letterSpacing: -1 }}>{title}</div>
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: center ? "center" : "flex-start", minHeight: 0 }}>
        {children}
      </div>
    </AbsoluteFill>
  );
};
