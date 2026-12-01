import React from "react";
import { Composition } from "remotion";
import { LadderVideo, LV_TOTAL } from "./LadderVideo";
import { DeckVideo, DECK_TOTAL } from "./deck/DeckVideo";
import { PipelineAuditVideo, PA_TOTAL } from "./PipelineAuditVideo";
import { OperationsVideo, OP_TOTAL } from "./OperationsVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* The full pitch deck, animated — exactly 2:30. */}
      <Composition id="Presentation" component={DeckVideo} durationInFrames={DECK_TOTAL} fps={30} width={1920} height={1080} />
      {/* The ladder / structured-product explainer (full-screen diagrams). */}
      <Composition id="LadderExplainer" component={LadderVideo} durationInFrames={LV_TOTAL} fps={30} width={1920} height={1080} />
      {/* App showcase, part 1 — pipeline + a slow walk through the invoice audit. */}
      <Composition id="PipelineAudit" component={PipelineAuditVideo} durationInFrames={PA_TOTAL} fps={30} width={1920} height={1080} />
      {/* App showcase, part 2 — agent, capital flywheel (real speed), on-chain transaction. */}
      <Composition id="Operations" component={OperationsVideo} durationInFrames={OP_TOTAL} fps={30} width={1920} height={1080} />
    </>
  );
};
