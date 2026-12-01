import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, Img, staticFile } from "remotion";
import { C, FONT, MONO } from "../theme";
import { Check, Pill, useRise, usePop } from "../ui";
import onchain from "../../public/onchain.json";

// Drop a file at demo-video/public/explorer.png to use a real explorer screenshot.
// Set USE_SCREENSHOT to true once it's in place.
const USE_SCREENSHOT = true;

const Field: React.FC<{ k: string; v: string; delay: number; mono?: boolean; color?: string }> = ({
  k,
  v,
  delay,
  mono,
  color = C.ink,
}) => {
  const r = useRise(delay, 12);
  return (
    <div style={{ ...r, display: "flex", justifyContent: "space-between", gap: 24, padding: "13px 0", borderBottom: `1px solid ${C.line}` }}>
      <span style={{ fontSize: 17, color: C.muted, whiteSpace: "nowrap" }}>{k}</span>
      <span
        style={{
          fontFamily: mono ? MONO : FONT,
          fontSize: 17,
          color,
          fontWeight: mono ? 400 : 600,
          textAlign: "right",
          wordBreak: "break-all",
        }}
      >
        {v}
      </span>
    </div>
  );
};

export const OnChain: React.FC = () => {
  const frame = useCurrentFrame();
  const head = useRise(2);
  const card = usePop(10);
  const badge = usePop(26);
  const h = onchain.headline as any;
  const urlGlow = interpolate(frame, [70, 90], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, padding: "60px 90px", justifyContent: "center" }}>
      <div style={{ ...head, textAlign: "center", marginBottom: 26 }}>
        <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: 1.6, textTransform: "uppercase", color: C.muted }}>
          Verify it yourself · testnet.xrpl.org
        </div>
        <div style={{ fontSize: 44, fontWeight: 700, color: C.ink, marginTop: 8, letterSpacing: -1 }}>
          Live on the public ledger
        </div>
      </div>

      <div style={{ ...card, maxWidth: 1080, margin: "0 auto", width: "100%" }}>
        {USE_SCREENSHOT ? (
          <Img
            src={staticFile("explorer.png")}
            style={{
              width: "100%",
              display: "block",
              borderRadius: 18,
              border: "1px solid #0a1626",
              boxShadow: "0 36px 90px -34px rgba(16,28,46,0.55)",
            }}
          />
        ) : (
          <div
            style={{
              background: C.surface,
              border: `1px solid ${C.line}`,
              borderRadius: 22,
              overflow: "hidden",
              boxShadow: "0 30px 70px -34px rgba(16,28,46,0.4)",
            }}
          >
            {/* explorer-style header bar */}
            <div style={{ background: "#0a1626", padding: "18px 28px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontFamily: MONO, fontSize: 16, color: "#cfe0f5" }}>XRPL Explorer · Payment</span>
              <Pill bg="rgba(14,158,122,0.18)" fg="#5fe3c0" dot>
                {h.engine_result}
              </Pill>
            </div>

            <div style={{ padding: "10px 32px 26px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "20px 0 6px" }}>
                <div style={{ ...badge }}>
                  <Check size={44} />
                </div>
                <div>
                  <div style={{ fontSize: 30, fontWeight: 700, color: C.ink }}>Transaction validated</div>
                  <div style={{ fontSize: 16, color: C.muted }}>Confirmed on {onchain.network}</div>
                </div>
                <div style={{ marginLeft: "auto", textAlign: "right" }}>
                  <div style={{ fontFamily: MONO, fontSize: 34, fontWeight: 600, color: C.mint }}>{h.amount}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: C.ink2 }}>{h.currency}</div>
                </div>
              </div>

              <Field k="Transaction hash" v={h.hash} delay={34} mono color={C.blue} />
              <Field k="Type" v="Payment (issued currency)" delay={40} />
              <Field k="Amount" v={`${h.amount} ${h.currency}`} delay={46} mono />
              <Field k="From (lender vault)" v={h.from} delay={52} mono />
              <Field k="To (exporter)" v={h.to} delay={58} mono />
              <Field k="Ledger index" v={String(h.ledger_index)} delay={64} mono />
            </div>
          </div>
        )}
      </div>

      <div
        style={{
          textAlign: "center",
          marginTop: 24,
          fontFamily: MONO,
          fontSize: 18,
          color: C.blue,
          opacity: urlGlow,
        }}
      >
        {h.explorer}
      </div>
    </AbsoluteFill>
  );
};
