import React from "react";
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/RobotoMono";
import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";
import { D } from "../theme";
import { Slide01 } from "./slides/Slide01";
import { Slide02 } from "./slides/Slide02";
import { Slide03 } from "./slides/Slide03";
import { Slide04 } from "./slides/Slide04";
import { Slide05 } from "./slides/Slide05";
import { Slide06 } from "./slides/Slide06";
import { Slide07 } from "./slides/Slide07";
import { Slide08 } from "./slides/Slide08";
import { Slide09 } from "./slides/Slide09";
import { Slide10 } from "./slides/Slide10";
import { Slide11 } from "./slides/Slide11";
import { Slide12 } from "./slides/Slide12";
import { Slide13 } from "./slides/Slide13";
import { Slide14 } from "./slides/Slide14";
import { Slide15 } from "./slides/Slide15";
import { Slide16 } from "./slides/Slide16";
import { Slide17 } from "./slides/Slide17";

loadInter();
loadMono();
loadArchivo();

const SLIDES = [Slide01, Slide02, Slide03, Slide04, Slide05, Slide06, Slide07, Slide08, Slide09, Slide10, Slide11, Slide12, Slide13, Slide14, Slide15, Slide16, Slide17];
const DURS = [330, 390, 360, 390, 390, 390, 360, 360, 360, 270, 150, 125, 125, 125, 125, 125, 125];
export const DECK_TOTAL = DURS.reduce((a, b) => a + b, 0); // 4500 = 150s
const XFADE = 16;
const BLUE = "#3a53e0";

const starts: number[] = [];
DURS.reduce((acc, d, i) => { starts[i] = acc; return acc + d; }, 0);

const FadeIn: React.FC<React.PropsWithChildren<{ first: boolean }>> = ({ children, first }) => {
  const f = useCurrentFrame();
  const op = first ? 1 : interpolate(f, [0, XFADE], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: op }}>{children}</AbsoluteFill>;
};

const ProgressBar: React.FC = () => {
  const f = useCurrentFrame();
  const p = Math.min(1, f / DECK_TOTAL);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", pointerEvents: "none" }}>
      <div style={{ height: 5, background: "rgba(22,30,69,0.08)" }}>
        <div style={{ height: "100%", width: `${p * 100}%`, background: BLUE }} />
      </div>
    </AbsoluteFill>
  );
};

export const DeckVideo: React.FC = () => (
  <AbsoluteFill style={{ background: D.bg }}>
    {SLIDES.map((S, i) => {
      const isLast = i === SLIDES.length - 1;
      const span = isLast ? DURS[i] : DURS[i] + XFADE;
      return (
        <Sequence key={i} from={starts[i]} durationInFrames={span} name={`slide-${i + 1}`}>
          <FadeIn first={i === 0}><S /></FadeIn>
        </Sequence>
      );
    })}
    <ProgressBar />
  </AbsoluteFill>
);
