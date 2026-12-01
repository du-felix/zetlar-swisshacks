import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, spring, useVideoConfig } from "remotion";
import { C, FONT, MONO } from "../theme";
import { Check, useRise } from "../ui";
import onchain from "../../public/onchain.json";

const STEPS = [
  { t: "Invoice anchored on-chain", d: "Encrypted hash committed — kills double-pledging" },
  { t: "Contract accepted by buyer", d: "US obligor co-signs on-chain (XLS-70)" },
  { t: "Receivable tokenized", d: "Becomes an on-chain asset (MPToken)" },
];

const Step: React.FC<{ i: number; t: string; d: string }> = ({ i, t, d }) => {
  const delay = 10 + i * 16;
  const r = useRise(delay, 14);
  return (
    <div style={{ ...r, display: "flex", gap: 16, alignItems: "flex-start" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <Check size={30} bg={C.cyan} color={C.dark} />
        {i < STEPS.length && (
          <div style={{ width: 2, height: 30, background: "rgba(56,224,200,0.35)", marginTop: 4 }} />
        )}
      </div>
      <div style={{ paddingBottom: 18 }}>
        <div style={{ fontSize: 22, fontWeight: 600, color: "#fff" }}>{t}</div>
        <div style={{ fontSize: 16, color: "#9fb0c8", marginTop: 3 }}>{d}</div>
      </div>
    </div>
  );
};

export const Transaction: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const head = useRise(2);
  const cardSpring = spring({ frame: frame - 62, fps, config: { damping: 14, mass: 0.7 } });
  const amount = interpolate(frame, [70, 100], [0, 48500], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const hashReveal = interpolate(frame, [100, 116], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const h = onchain.headline;

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(130% 100% at 80% 10%, #16233c 0%, ${C.dark} 55%)`,
        fontFamily: FONT,
        padding: "70px 90px",
      }}
    >
      <div style={{ ...head, display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ width: 11, height: 11, borderRadius: 999, background: C.cyan }} />
        <span style={{ fontFamily: MONO, fontSize: 17, letterSpacing: 2, color: C.cyan }}>
          ON-CHAIN · XRPL TESTNET
        </span>
      </div>
      <div style={{ ...head, fontSize: 46, fontWeight: 700, color: "#fff", marginTop: 12, letterSpacing: -1 }}>
        The actual stablecoin settlement
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 40, marginTop: 40, alignItems: "center" }}>
        <div>
          {STEPS.map((s, i) => (
            <Step key={s.t} i={i} t={s.t} d={s.d} />
          ))}
        </div>

        {/* Headline RLUSD advance card */}
        <div
          style={{
            transform: `scale(${interpolate(cardSpring, [0, 1], [0.8, 1])})`,
            opacity: Math.min(1, cardSpring * 1.4),
            background: "rgba(255,255,255,0.04)",
            border: `1px solid rgba(56,224,200,0.4)`,
            borderRadius: 24,
            padding: 36,
            boxShadow: "0 30px 80px -30px rgba(56,224,200,0.5)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Check size={26} bg={C.cyan} color={C.dark} />
            <span style={{ fontFamily: MONO, fontSize: 15, letterSpacing: 1.5, color: C.cyan }}>
              ADVANCE FUNDED
            </span>
          </div>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 70,
              fontWeight: 600,
              color: "#fff",
              marginTop: 14,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {Math.round(amount).toLocaleString("en-US")}
          </div>
          <div style={{ fontSize: 26, fontWeight: 700, color: C.cyan, marginTop: -4 }}>RLUSD</div>
          <div style={{ fontSize: 16, color: "#9fb0c8", marginTop: 8 }}>
            Lender vault → exporter · paid in minutes
          </div>

          <div style={{ opacity: hashReveal, marginTop: 22, borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 16 }}>
            <div style={{ fontSize: 13, color: "#7f93ad", textTransform: "uppercase", letterSpacing: 1.2 }}>
              Validated tx · {h.engine_result}
            </div>
            <div style={{ fontFamily: MONO, fontSize: 16, color: C.cyan, marginTop: 6, wordBreak: "break-all" }}>
              {h.hash}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
