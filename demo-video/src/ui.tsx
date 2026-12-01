import React from "react";
import {
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import { C, FONT } from "./theme";

// ---- entrance helpers --------------------------------------------------------

export const useRise = (delay = 0, dist = 22) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 200 } });
  return {
    opacity: s,
    transform: `translateY(${interpolate(s, [0, 1], [dist, 0])}px)`,
  };
};

export const usePop = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 12, mass: 0.6 } });
  return { transform: `scale(${interpolate(s, [0, 1], [0.7, 1])})`, opacity: Math.min(1, s * 1.4) };
};

// count from 0 -> value over `dur` frames starting at `delay`
export const useCount = (value: number, delay = 0, dur = 40) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [delay, delay + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  return value * p;
};

export const fmt = (n: number, dp = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });

// ---- primitives --------------------------------------------------------------

export const Card: React.FC<
  React.PropsWithChildren<{ style?: React.CSSProperties; pad?: number }>
> = ({ children, style, pad = 28 }) => (
  <div
    style={{
      background: C.surface,
      border: `1px solid ${C.line}`,
      borderRadius: 22,
      padding: pad,
      boxShadow:
        "0 1px 2px rgba(16,28,46,0.04), 0 26px 60px -34px rgba(16,28,46,0.30)",
      ...style,
    }}
  >
    {children}
  </div>
);

export const Eyebrow: React.FC<React.PropsWithChildren<{ color?: string }>> = ({
  children,
  color = C.muted,
}) => (
  <div
    style={{
      fontFamily: FONT,
      fontSize: 15,
      fontWeight: 600,
      letterSpacing: 1.6,
      textTransform: "uppercase",
      color,
    }}
  >
    {children}
  </div>
);

export const Pill: React.FC<
  React.PropsWithChildren<{ bg: string; fg: string; dot?: boolean }>
> = ({ children, bg, fg, dot }) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      background: bg,
      color: fg,
      fontFamily: FONT,
      fontWeight: 600,
      fontSize: 16,
      padding: "7px 14px",
      borderRadius: 999,
    }}
  >
    {dot && (
      <span
        style={{ width: 9, height: 9, borderRadius: 999, background: fg, display: "inline-block" }}
      />
    )}
    {children}
  </span>
);

export const Check: React.FC<{ size?: number; color?: string; bg?: string }> = ({
  size = 26,
  color = "#fff",
  bg = C.mint,
}) => (
  <span
    style={{
      width: size,
      height: size,
      borderRadius: 999,
      background: bg,
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    }}
  >
    <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
      <path
        d="M20 6 9 17l-5-5"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);
