import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/RobotoMono";
import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";
import { WebPipeline, WebInvoiceAudit } from "./scenes/Web";
import { Z } from "./theme";

loadInter();
loadMono();
loadArchivo();

const FADE = 14;
// Pipeline, then a slow readable pan through the full invoice audit.
export const PA_SCENES = { pipeline: 150, invoice: 360 };
export const PA_TOTAL = Object.values(PA_SCENES).reduce((a, b) => a + b, 0);

const Fade: React.FC<React.PropsWithChildren<{ dur: number }>> = ({ children, dur }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, FADE, dur - FADE, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const PipelineAuditVideo: React.FC = () => (
  <AbsoluteFill style={{ background: Z.base }}>
    <Series>
      <Series.Sequence durationInFrames={PA_SCENES.pipeline}><Fade dur={PA_SCENES.pipeline}><WebPipeline /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={PA_SCENES.invoice}>
        <Fade dur={PA_SCENES.invoice}><WebInvoiceAudit panStart={26} panEnd={330} /></Fade>
      </Series.Sequence>
    </Series>
  </AbsoluteFill>
);
