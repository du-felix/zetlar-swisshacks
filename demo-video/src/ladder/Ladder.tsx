import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { C } from "../theme";
import { Reframe } from "./Reframe";
import { Stack } from "./Stack";
import { Flow } from "./Flow";
import { Waterfall } from "./Waterfall";
import { Cycle } from "./Cycle";
import { Tail } from "./Tail";

const FADE = 14;

export const LADDER_SCENES = {
  reframe: 200,
  stack: 210,
  flow: 220,
  waterfall: 230,
  cycle: 230,
  tail: 210,
};
export const LADDER_TOTAL = Object.values(LADDER_SCENES).reduce((a, b) => a + b, 0);

const Fade: React.FC<React.PropsWithChildren<{ dur: number }>> = ({ children, dur }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, FADE, dur - FADE, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const Ladder: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Series>
      <Series.Sequence durationInFrames={LADDER_SCENES.reframe}><Fade dur={LADDER_SCENES.reframe}><Reframe /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LADDER_SCENES.stack}><Fade dur={LADDER_SCENES.stack}><Stack /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LADDER_SCENES.flow}><Fade dur={LADDER_SCENES.flow}><Flow /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LADDER_SCENES.waterfall}><Fade dur={LADDER_SCENES.waterfall}><Waterfall /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LADDER_SCENES.cycle}><Fade dur={LADDER_SCENES.cycle}><Cycle /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LADDER_SCENES.tail}><Fade dur={LADDER_SCENES.tail}><Tail /></Fade></Series.Sequence>
    </Series>
  </AbsoluteFill>
);
