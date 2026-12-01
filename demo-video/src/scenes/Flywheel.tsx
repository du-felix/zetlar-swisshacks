import React from "react";
import { AbsoluteFill, OffthreadVideo, staticFile, interpolate, useCurrentFrame } from "remotion";
import { Z, D, FONT, MONO } from "../theme";
import { useRise, usePop } from "../deck/kit";

// Animated highlight ring over the right-side "Follow one loan" transactions list.
const HighlightTxns: React.FC<{ w: number; h: number }> = ({ w, h }) => {
  const frame = useCurrentFrame();
  const rx = w * 0.185, ry = h * 0.27;
  const cx = w * 0.785, cy = h * 0.60;
  const peri = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const draw = interpolate(frame, [44, 80], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const labO = interpolate(frame, [78, 96], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <svg width={w} height={h} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="#e8920c" strokeWidth={5}
        strokeLinecap="round" strokeDasharray={peri} strokeDashoffset={peri * (1 - draw)}
        transform={`rotate(-8 ${cx} ${cy})`} />
      <g opacity={labO}>
        <rect x={cx - rx - 6} y={cy - ry - 46} width={250} height={34} rx={17} fill="#e8920c" />
        <text x={cx - rx - 6 + 125} y={cy - ry - 23} textAnchor="middle" fontFamily="'JetBrains Mono',monospace" fontSize={16} fontWeight={700} fill="#fff">every loop = on-chain txns</text>
      </g>
    </svg>
  );
};

const Chip: React.FC<{ delay: number; bg: string; fg: string; children: React.ReactNode }> = ({ delay, bg, fg, children }) => {
  const r = usePop(delay);
  return (
    <span style={{ ...r, display: "inline-flex", alignItems: "center", gap: 9, background: bg, color: fg, fontFamily: FONT, fontWeight: 700, fontSize: 19, padding: "11px 20px", borderRadius: 999, boxShadow: "0 10px 24px -14px rgba(16,28,46,0.35)" }}>
      {children}
    </span>
  );
};

export const FlywheelScene: React.FC = () => {
  const frame = useCurrentFrame();
  const head = useRise(2);
  const frameIn = usePop(8);
  const w = 1280;
  const contentH = w * (900 / 1440); // 800
  const glow = interpolate(frame, [8, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, #ffffff 0%, ${Z.base} 60%)`, fontFamily: FONT, padding: "40px 80px" }}>
      <div style={{ ...head, textAlign: "center" }}>
        <div style={{ fontFamily: MONO, fontSize: 15, fontWeight: 700, letterSpacing: 3, color: D.blue, textTransform: "uppercase" }}>Capital flywheel · the profit engine</div>
        <div style={{ fontSize: 42, fontWeight: 800, color: D.ink, marginTop: 6, letterSpacing: -1 }}>
          Every loop puts capital <span style={{ color: D.blue }}>back to work</span>
        </div>
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 22 }}>
        <div style={{ ...frameIn, width: w, borderRadius: 16, overflow: "hidden", background: "#fff", border: `1px solid ${Z.line}`, boxShadow: `0 50px 110px -42px rgba(58,83,224,${0.4 * glow}), 0 30px 60px -34px rgba(16,28,46,0.45)` }}>
          <div style={{ height: 44, background: "#f1f4f9", borderBottom: `1px solid ${Z.line}`, display: "flex", alignItems: "center", padding: "0 16px", gap: 12 }}>
            <div style={{ display: "flex", gap: 8 }}>{["#ff5f57", "#febc2e", "#28c840"].map((c) => <span key={c} style={{ width: 12, height: 12, borderRadius: 999, background: c }} />)}</div>
            <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
              <div style={{ background: "#fff", border: `1px solid ${Z.line}`, borderRadius: 8, padding: "5px 18px", minWidth: 360, textAlign: "center", fontFamily: MONO, fontSize: 14, color: D.muted }}>app.zetlar.com/flywheel</div>
            </div>
            <div style={{ width: 46 }} />
          </div>
          <div style={{ position: "relative", width: w, height: contentH, overflow: "hidden", background: "#fff" }}>
            <OffthreadVideo src={staticFile("shots/flywheel.mp4")} playbackRate={1} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        </div>

        <div style={{ display: "flex", gap: 16 }}>
          <Chip delay={30} bg={D.blueSoft} fg={D.blue}>♻ 6.1× recycled / yr</Chip>
          <Chip delay={42} bg="#eef1fb" fg={D.navy}>every stage = a real XRPL transaction</Chip>
          <Chip delay={54} bg={D.greenSoft} fg={D.green}>→ exporter funded · the pool earns yield</Chip>
        </div>
      </div>
    </AbsoluteFill>
  );
};
