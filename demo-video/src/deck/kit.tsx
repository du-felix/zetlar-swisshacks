import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { D, FONT, MONO, ARCHIVO } from "../theme";

// ---------- motion hooks ----------
export const useRise = (delay = 0, dist = 24) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - delay, fps, config: { damping: 200 } });
  return { opacity: s, transform: `translateY(${interpolate(s, [0, 1], [dist, 0])}px)` };
};
export const usePop = (delay = 0) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - delay, fps, config: { damping: 13, mass: 0.6 } });
  return { opacity: Math.min(1, s * 1.5), transform: `scale(${interpolate(s, [0, 1], [0.6, 1])})` };
};
export const useReveal = (delay = 0, dur = 40) => {
  const f = useCurrentFrame();
  return interpolate(f, [delay, delay + dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
};

export const fmt = (n: number, dp = 0) => n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });

// ---------- count-up number ----------
export const Num: React.FC<{
  to: number; from?: number; delay?: number; dur?: number; decimals?: number;
  prefix?: string; suffix?: string; style?: React.CSSProperties;
}> = ({ to, from = 0, delay = 8, dur = 42, decimals = 0, prefix = "", suffix = "", style }) => {
  const p = useReveal(delay, dur);
  const v = from + (to - from) * p;
  return <span style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums", ...style }}>{prefix}{fmt(v, decimals)}{suffix}</span>;
};

// ---------- slide frame (kicker + title + footer) ----------
export const DeckFrame: React.FC<React.PropsWithChildren<{
  no?: string; kicker?: string; title?: React.ReactNode; subtitle?: React.ReactNode;
  page?: number; pad?: number; dark?: boolean;
}>> = ({ no, kicker, title, subtitle, children, page, pad = 84, dark = false }) => {
  const k = useRise(2, 14);
  const t = useRise(8);
  const s = useRise(16);
  const ink = dark ? "#ffffff" : D.ink;
  const muted = dark ? "rgba(255,255,255,0.66)" : D.muted;
  return (
    <AbsoluteFill style={{
      background: dark ? `radial-gradient(120% 120% at 80% 0%, ${D.navy} 0%, #0c1230 70%)` : `linear-gradient(160deg, #ffffff 0%, ${D.bg} 55%, ${D.bg2} 100%)`,
      fontFamily: FONT, padding: pad, display: "flex", flexDirection: "column",
    }}>
      {(no || kicker) && (
        <div style={{ ...k, display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
          {no && <span style={{ fontFamily: MONO, fontSize: 17, fontWeight: 700, color: D.blue, letterSpacing: 2 }}>{no}</span>}
          {kicker && <span style={{ fontFamily: MONO, fontSize: 16, fontWeight: 600, letterSpacing: 3, color: dark ? "rgba(255,255,255,0.7)" : D.muted, textTransform: "uppercase" }}>{kicker}</span>}
        </div>
      )}
      {title && <div style={{ ...t, fontSize: 56, fontWeight: 800, letterSpacing: -1.4, color: ink, lineHeight: 1.04 }}>{title}</div>}
      {subtitle && <div style={{ ...s, fontSize: 23, color: muted, marginTop: 16, maxWidth: 1500, lineHeight: 1.45 }}>{subtitle}</div>}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", minHeight: 0, marginTop: title ? 22 : 0 }}>
        {children}
      </div>
      <div style={{ position: "absolute", left: pad, right: pad, bottom: 34, display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 14, color: dark ? "rgba(255,255,255,0.5)" : D.faint }}>
        <span style={{ fontFamily: ARCHIVO, fontWeight: 800, letterSpacing: "-0.04em", color: dark ? "rgba(255,255,255,0.8)" : D.navy, fontSize: 17 }}>{"{ zetlar }"}</span>
        <span>SwissHacks 2026 · Ripple Challenge</span>
        <span>{page ? `${String(page).padStart(2, "0")} / 17` : ""}</span>
      </div>
    </AbsoluteFill>
  );
};

// ---------- big stat tile ----------
export const Stat: React.FC<{
  to?: number; staticValue?: string; label?: string; sub?: string; color?: string;
  prefix?: string; suffix?: string; decimals?: number; delay?: number; size?: number;
}> = ({ to, staticValue, label, sub, color = D.ink, prefix, suffix, decimals = 0, delay = 10, size = 64 }) => {
  const r = usePop(delay);
  return (
    <div style={{ ...r }}>
      {label && <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: 1.4, textTransform: "uppercase", color: D.muted }}>{label}</div>}
      <div style={{ fontFamily: MONO, fontSize: size, fontWeight: 700, color, marginTop: 6, lineHeight: 1 }}>
        {to !== undefined ? <Num to={to} delay={delay + 4} decimals={decimals} prefix={prefix} suffix={suffix} /> : <>{prefix}{staticValue}{suffix}</>}
      </div>
      {sub && <div style={{ fontSize: 16, color: D.muted, marginTop: 10, lineHeight: 1.4, maxWidth: 420 }}>{sub}</div>}
    </div>
  );
};

export const Card: React.FC<React.PropsWithChildren<{ style?: React.CSSProperties; delay?: number; pad?: number; accent?: string }>> = ({ children, style, delay = 0, pad = 26, accent }) => {
  const r = useRise(delay);
  return (
    <div style={{
      ...r, background: D.surface, border: `1px solid ${D.line}`, borderRadius: 20, padding: pad,
      boxShadow: "0 1px 2px rgba(16,28,46,0.04), 0 24px 50px -34px rgba(16,28,46,0.28)",
      borderTop: accent ? `3px solid ${accent}` : undefined, ...style,
    }}>{children}</div>
  );
};

export const Pill: React.FC<React.PropsWithChildren<{ bg?: string; fg?: string; dot?: boolean }>> = ({ children, bg = D.blueSoft, fg = D.blue, dot }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, background: bg, color: fg, fontFamily: FONT, fontWeight: 700, fontSize: 15, padding: "7px 14px", borderRadius: 999 }}>
    {dot && <span style={{ width: 8, height: 8, borderRadius: 999, background: fg }} />}{children}
  </span>
);

// ---------- animated bar chart (vertical) ----------
export const Bars: React.FC<{
  data: { label: string; value: number; color?: string; display?: string }[];
  delay?: number; height?: number; max?: number;
}> = ({ data, delay = 8, height = 320, max }) => {
  const top = max ?? Math.max(...data.map((d) => d.value));
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 22, height }}>
      {data.map((d, i) => {
        const grow = useReveal(delay + i * 6, 30);
        const h = (Math.abs(d.value) / top) * (height - 60) * grow;
        return (
          <div key={d.label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
            <div style={{ fontFamily: MONO, fontSize: 20, fontWeight: 700, color: d.color ?? D.blue, marginBottom: 8, opacity: grow }}>{d.display ?? fmt(d.value)}</div>
            <div style={{ width: "100%", height: h, background: d.color ?? D.blue, borderRadius: "8px 8px 0 0" }} />
            <div style={{ fontSize: 15, color: D.muted, marginTop: 10, textAlign: "center" }}>{d.label}</div>
          </div>
        );
      })}
    </div>
  );
};

// ---------- animated line chart (draws in) ----------
export const LineChart: React.FC<{
  points: number[]; width: number; height: number; delay?: number; color?: string;
  fill?: boolean; strokeWidth?: number;
}> = ({ points, width, height, delay = 8, color = D.blue, fill = true, strokeWidth = 4 }) => {
  const draw = useReveal(delay, 50);
  const max = Math.max(...points), min = Math.min(...points, 0);
  const px = (i: number) => (i / (points.length - 1)) * width;
  const py = (v: number) => height - ((v - min) / (max - min || 1)) * height;
  const d = points.map((v, i) => `${i === 0 ? "M" : "L"} ${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join(" ");
  const area = `${d} L ${width} ${height} L 0 ${height} Z`;
  const len = width * 1.6;
  return (
    <svg width={width} height={height} style={{ overflow: "visible" }}>
      {fill && <path d={area} fill={color} opacity={0.10 * draw} />}
      <path d={d} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
    </svg>
  );
};

// ---------- numbered flow / steps ----------
export const Flow: React.FC<{
  steps: { title: string; sub?: string }[]; delay?: number; color?: string; vertical?: boolean;
}> = ({ steps, delay = 8, color = D.blue, vertical = false }) => (
  <div style={{ display: "flex", flexDirection: vertical ? "column" : "row", gap: vertical ? 14 : 18, alignItems: "stretch" }}>
    {steps.map((s, i) => {
      const r = usePop(delay + i * 7);
      return (
        <React.Fragment key={i}>
          <div style={{ ...r, flex: 1, background: D.surface, border: `1px solid ${D.line}`, borderRadius: 16, padding: 22 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 34, height: 34, borderRadius: 999, background: color, color: "#fff", fontFamily: MONO, fontWeight: 700, fontSize: 16 }}>{i + 1}</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: D.ink, marginTop: 12 }}>{s.title}</div>
            {s.sub && <div style={{ fontSize: 15, color: D.muted, marginTop: 5, lineHeight: 1.4 }}>{s.sub}</div>}
          </div>
        </React.Fragment>
      );
    })}
  </div>
);
