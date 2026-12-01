import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { C, MONO } from "../theme";
import { useRise, usePop } from "../ui";
import { LScene } from "./frame";

const BARS = Array.from({ length: 44 }).map((_, i) => {
  const x = (i - 30) / 8;
  const h = Math.exp(-x * x / 2);
  return { i, h, loss: i < 6 };
});

export const Tail: React.FC = () => {
  const frame = useCurrentFrame();
  const grow = interpolate(frame, [16, 50], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <LScene eyebrow="The honesty layer · Monte-Carlo tail (Vasicek copula)" title="The junior is paid to absorb the tail">
      <div style={{ display: "grid", gridTemplateColumns: "1.25fr 1fr", gap: 40, alignItems: "center" }}>
        <div style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 22, padding: "32px 30px 22px" }}>
          <div style={{ fontSize: 17, color: C.muted, marginBottom: 14 }}>Junior ROE distribution (per cycle · 20,000 draws)</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 5, height: 380 }}>
            {BARS.map((b) => (
              <div key={b.i} style={{
                flex: 1, height: `${b.h * 100 * grow}%`,
                background: b.loss ? C.loss : C.junior, opacity: b.loss ? 0.9 : 0.72, borderRadius: 4,
              }} />
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontFamily: MONO, fontSize: 16, color: C.muted }}>
            <span style={{ color: C.loss }}>◄ worst 5% = CVaR</span>
            <span>mean +3.17% ►</span>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
          {[
            { d: 10, k: "CVaR (worst 5%)", v: "−11.8%", t: C.loss, s: "mean of the tail, per cycle" },
            { d: 22, k: "Junior wipeout", v: "low", t: C.holdback, s: "−100% of junior equity" },
            { d: 34, k: "Senior impairment", v: "~0%", t: C.senior, s: "behind 100k of first loss" },
            { d: 46, k: "Correlation (rho)", v: "0.05", t: C.ink, s: "the silent killer — capped by diversification" },
          ].map((c) => (
            <div key={c.k} style={{ ...usePop(c.d), background: C.surface, border: `2.5px solid ${c.t}`, borderRadius: 18, padding: 24 }}>
              <div style={{ fontSize: 14, color: C.muted, textTransform: "uppercase", letterSpacing: 0.8 }}>{c.k}</div>
              <div style={{ fontFamily: MONO, fontSize: 46, fontWeight: 700, color: c.t, marginTop: 6 }}>{c.v}</div>
              <div style={{ fontSize: 15, color: C.muted, marginTop: 6, lineHeight: 1.4 }}>{c.s}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ ...useRise(58), marginTop: 40, textAlign: "center", fontSize: 21, color: C.ink2 }}>
        We report <b>CVaR, not just VaR</b> — and show the wipeout probability, not assert safety. That is what makes the senior underwritable and the junior honest.
      </div>
    </LScene>
  );
};
