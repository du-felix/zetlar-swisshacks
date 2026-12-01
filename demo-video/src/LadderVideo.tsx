import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/RobotoMono";
import { LadderTitle } from "./ladder/LadderTitle";
import { Reframe } from "./ladder/Reframe";
import { Stack } from "./ladder/Stack";
import { Flow } from "./ladder/Flow";
import { Waterfall } from "./ladder/Waterfall";
import { Cycle } from "./ladder/Cycle";
import { Tail } from "./ladder/Tail";
import { C } from "./theme";

loadInter();
loadMono();

const FADE = 14;
export const LV_SCENES = { title: 96, reframe: 215, stack: 225, flow: 230, waterfall: 240, cycle: 240, tail: 220 };
export const LV_TOTAL = Object.values(LV_SCENES).reduce((a, b) => a + b, 0);

const Fade: React.FC<React.PropsWithChildren<{ dur: number }>> = ({ children, dur }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, FADE, dur - FADE, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const LadderVideo: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Series>
      <Series.Sequence durationInFrames={LV_SCENES.title}><Fade dur={LV_SCENES.title}><LadderTitle /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LV_SCENES.reframe}><Fade dur={LV_SCENES.reframe}><Reframe /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LV_SCENES.stack}><Fade dur={LV_SCENES.stack}><Stack /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LV_SCENES.flow}><Fade dur={LV_SCENES.flow}><Flow /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LV_SCENES.waterfall}><Fade dur={LV_SCENES.waterfall}><Waterfall /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LV_SCENES.cycle}><Fade dur={LV_SCENES.cycle}><Cycle /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={LV_SCENES.tail}><Fade dur={LV_SCENES.tail}><Tail /></Fade></Series.Sequence>
    </Series>
  </AbsoluteFill>
);
