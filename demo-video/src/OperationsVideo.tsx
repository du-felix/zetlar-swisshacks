import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/RobotoMono";
import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";
import { FlywheelScene } from "./scenes/Flywheel";
import { OnChainLoanSet } from "./scenes/OnChainLoanSet";
import { Z } from "./theme";

loadInter();
loadMono();
loadArchivo();

const FADE = 14;
// Capital Flywheel (the circle, real 1× speed) → on-chain transaction. No agent.
export const OP_SCENES = { flywheel: 230, transaction: 180 };
export const OP_TOTAL = Object.values(OP_SCENES).reduce((a, b) => a + b, 0);

const Fade: React.FC<React.PropsWithChildren<{ dur: number }>> = ({ children, dur }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, FADE, dur - FADE, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const OperationsVideo: React.FC = () => (
  <AbsoluteFill style={{ background: Z.base }}>
    <Series>
      <Series.Sequence durationInFrames={OP_SCENES.flywheel}><Fade dur={OP_SCENES.flywheel}><FlywheelScene /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={OP_SCENES.transaction}><Fade dur={OP_SCENES.transaction}><OnChainLoanSet /></Fade></Series.Sequence>
    </Series>
  </AbsoluteFill>
);
