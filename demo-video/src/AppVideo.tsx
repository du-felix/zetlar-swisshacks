import React from "react";
import { AbsoluteFill, Series, interpolate, useCurrentFrame } from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/RobotoMono";
import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";
import { Title } from "./scenes/Title";
import { WebOverview, WebPipeline, WebInvoiceAudit, WebAgent } from "./scenes/Web";
import { FlywheelScene } from "./scenes/Flywheel";
import { OnChainLoanSet } from "./scenes/OnChainLoanSet";
import { Z } from "./theme";

loadInter();
loadMono();
loadArchivo();

const FADE = 14;
// Pipeline's original 150-frame slot is split between the pipeline list and the
// invoice-detail audit; every other scene keeps its original length (total ~33s).
export const AV_SCENES = { title: 78, overview: 120, pipeline: 60, invoice: 90, agent: 196, flywheel: 215, transaction: 165 };
export const AV_TOTAL = Object.values(AV_SCENES).reduce((a, b) => a + b, 0);

const Fade: React.FC<React.PropsWithChildren<{ dur: number }>> = ({ children, dur }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, FADE, dur - FADE, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const AppVideo: React.FC = () => (
  <AbsoluteFill style={{ background: Z.base }}>
    <Series>
      <Series.Sequence durationInFrames={AV_SCENES.title}><Fade dur={AV_SCENES.title}><Title /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={AV_SCENES.overview}><Fade dur={AV_SCENES.overview}><WebOverview /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={AV_SCENES.pipeline}><Fade dur={AV_SCENES.pipeline}><WebPipeline /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={AV_SCENES.invoice}><Fade dur={AV_SCENES.invoice}><WebInvoiceAudit /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={AV_SCENES.agent}><Fade dur={AV_SCENES.agent}><WebAgent /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={AV_SCENES.flywheel}><Fade dur={AV_SCENES.flywheel}><FlywheelScene /></Fade></Series.Sequence>
      <Series.Sequence durationInFrames={AV_SCENES.transaction}><Fade dur={AV_SCENES.transaction}><OnChainLoanSet /></Fade></Series.Sequence>
    </Series>
  </AbsoluteFill>
);
