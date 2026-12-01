import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/RobotoMono";
import { Title } from "./scenes/Title";
import { WebOverview, WebAgent, WebInvoice } from "./scenes/Web";
import { Ladder, LADDER_TOTAL } from "./ladder/Ladder";
import { OnChain } from "./scenes/OnChain";
import { C } from "./theme";

loadInter();
loadMono();

const FADE = 14;

export const SCENES = {
  title: 84,
  webOverview: 160,
  webAgent: 200,
  webInvoice: 160,
  ladder: LADDER_TOTAL,
  onchain: 174,
};
export const TOTAL = Object.values(SCENES).reduce((a, b) => a + b, 0);

const Scene: React.FC<React.PropsWithChildren<{ dur: number }>> = ({ children, dur }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, FADE, dur - FADE, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const Main: React.FC = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <Series>
      <Series.Sequence durationInFrames={SCENES.title}><Scene dur={SCENES.title}><Title /></Scene></Series.Sequence>
      <Series.Sequence durationInFrames={SCENES.webOverview}><Scene dur={SCENES.webOverview}><WebOverview /></Scene></Series.Sequence>
      <Series.Sequence durationInFrames={SCENES.webAgent}><Scene dur={SCENES.webAgent}><WebAgent /></Scene></Series.Sequence>
      <Series.Sequence durationInFrames={SCENES.webInvoice}><Scene dur={SCENES.webInvoice}><WebInvoice /></Scene></Series.Sequence>
      <Series.Sequence durationInFrames={SCENES.ladder}><Ladder /></Series.Sequence>
      <Series.Sequence durationInFrames={SCENES.onchain}><Scene dur={SCENES.onchain}><OnChain /></Scene></Series.Sequence>
    </Series>
  </AbsoluteFill>
);
