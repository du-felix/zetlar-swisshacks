import React from "react";
import { AbsoluteFill, Img, staticFile, interpolate, useCurrentFrame, Easing } from "remotion";
import { C, Z, FONT } from "../theme";
import { useRise } from "../ui";

const Caption: React.FC<{ eyebrow: string; title: string }> = ({ eyebrow, title }) => {
  const r = useRise(2);
  return (
    <div style={{ ...r, position: "absolute", top: 44, left: 90, zIndex: 2 }}>
      <div style={{ fontFamily: FONT, fontSize: 15, fontWeight: 700, letterSpacing: 1.6, textTransform: "uppercase", color: Z.blue }}>{eyebrow}</div>
      <div style={{ fontSize: 38, fontWeight: 800, color: Z.ink, marginTop: 6, letterSpacing: -0.8 }}>{title}</div>
    </div>
  );
};

const Chrome: React.FC<React.PropsWithChildren<{ url: string; w: number; top: number }>> = ({ url, w, top, children }) => (
  <div style={{
    position: "absolute", left: "50%", top, transform: "translateX(-50%)", width: w,
    borderRadius: 16, overflow: "hidden", background: "#fff", border: `1px solid ${Z.line}`,
    boxShadow: "0 50px 110px -45px rgba(16,28,46,0.6)",
  }}>
    <div style={{ height: 44, background: "#f1f4f9", borderBottom: `1px solid ${Z.line}`, display: "flex", alignItems: "center", padding: "0 16px", gap: 14 }}>
      <div style={{ display: "flex", gap: 8 }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => <span key={c} style={{ width: 12, height: 12, borderRadius: 999, background: c }} />)}
      </div>
      <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
        <div style={{ background: "#fff", border: `1px solid ${Z.line}`, borderRadius: 8, padding: "5px 18px", minWidth: 380, textAlign: "center", fontFamily: "monospace", fontSize: 14, color: Z.muted }}>{url}</div>
      </div>
      <div style={{ width: 46 }} />
    </div>
    {children}
  </div>
);

// 16:10 still in a browser frame with a slow zoom
const WebStill: React.FC<{ eyebrow: string; title: string; url: string; shot: string }> = ({ eyebrow, title, url, shot }) => {
  const frame = useCurrentFrame();
  const w = 1360;
  const scale = interpolate(frame, [0, 160], [1.0, 1.02], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: Z.base, fontFamily: FONT }}>
      <Caption eyebrow={eyebrow} title={title} />
      <Chrome url={url} w={w} top={150}>
        <div style={{ width: w, height: w * (1800 / 2880), overflow: "hidden" }}>
          <Img src={staticFile(shot)} style={{ width: "100%", display: "block", transform: `scale(${scale})`, transformOrigin: "top center" }} />
        </div>
      </Chrome>
    </AbsoluteFill>
  );
};

export const WebOverview: React.FC = () => (
  <WebStill eyebrow="The product · rendered" title="The operator cockpit" url="app.zetlar.com/overview" shot="shots/overview.png" />
);

export const WebPipeline: React.FC = () => (
  <WebStill eyebrow="Pipeline · every deal queued" title="From submitted to repaid" url="app.zetlar.com/pipeline" shot="shots/pipeline.png" />
);

export const WebInvoice: React.FC = () => {
  const frame = useCurrentFrame();
  const w = 1360;
  const scale = interpolate(frame, [0, 160], [1.0, 1.02], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: Z.base, fontFamily: FONT }}>
      <Caption eyebrow="On-chain rails · per invoice" title="Real XLS-66 loan, real Devnet tx" />
      <Chrome url="app.zetlar.com/pipeline/INV-2041" w={w} top={150}>
        <div style={{ width: w, height: w * (1800 / 2880), overflow: "hidden" }}>
          <Img src={staticFile("shots/invoice.png")} style={{ width: "100%", display: "block", transform: `scale(${scale})`, transformOrigin: "top center" }} />
        </div>
      </Chrome>
    </AbsoluteFill>
  );
};

// Invoice detail: pan down the full audit page (verdict → gates → risk → on-chain trail)
const INVOICE_IMG_H = 3782; // real height of invoice-full.png (px @2880 wide)
export const WebInvoiceAudit: React.FC<{ panStart?: number; panEnd?: number }> = ({ panStart = 12, panEnd = 76 }) => {
  const frame = useCurrentFrame();
  const w = 1360;
  const viewH = 800;
  const imgH = w * (INVOICE_IMG_H / 2880);
  const maxPan = Math.max(0, imgH - viewH);
  const pan = interpolate(frame, [panStart, panEnd], [0, maxPan], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.ease),
  });
  return (
    <AbsoluteFill style={{ background: Z.base, fontFamily: FONT }}>
      <Caption eyebrow="Invoice detail · the audit" title="Every decision, on the record" />
      <Chrome url="app.zetlar.com/pipeline/INV-2041" w={w} top={150}>
        <div style={{ width: w, height: viewH, overflow: "hidden" }}>
          <Img src={staticFile("shots/invoice-full.png")} style={{ width: "100%", display: "block", transform: `translateY(${-pan}px)` }} />
        </div>
      </Chrome>
    </AbsoluteFill>
  );
};

// Tall feed: pan down to reveal the saved on-chain transactions
export const WebAgent: React.FC = () => {
  const frame = useCurrentFrame();
  const w = 1360;
  const viewH = 800;
  const imgH = w * (5190 / 2880); // rendered height of the tall feed image
  const maxPan = imgH - viewH;
  const pan = interpolate(frame, [20, 175], [0, maxPan], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.ease),
  });
  return (
    <AbsoluteFill style={{ background: Z.base, fontFamily: FONT }}>
      <Caption eyebrow="AI agent · autonomous underwriter" title="Every decision + its on-chain proof" />
      <Chrome url="app.zetlar.com/agent" w={w} top={150}>
        <div style={{ width: w, height: viewH, overflow: "hidden" }}>
          <Img src={staticFile("shots/agent-feed.png")} style={{ width: "100%", display: "block", transform: `translateY(${-pan}px)` }} />
        </div>
      </Chrome>
    </AbsoluteFill>
  );
};
