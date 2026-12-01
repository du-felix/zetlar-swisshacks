import React from "react";
import { C, MONO } from "../theme";

// A macOS-style browser window chrome to present a real rendered screenshot.
export const BrowserFrame: React.FC<
  React.PropsWithChildren<{ url: string; width?: number; style?: React.CSSProperties }>
> = ({ url, width = 1500, children, style }) => (
  <div
    style={{
      width,
      borderRadius: 16,
      overflow: "hidden",
      background: "#fff",
      border: `1px solid ${C.line}`,
      boxShadow: "0 40px 100px -40px rgba(16,28,46,0.55)",
      ...style,
    }}
  >
    {/* title bar */}
    <div style={{ height: 46, background: "#f1f4f9", borderBottom: `1px solid ${C.line}`, display: "flex", alignItems: "center", padding: "0 16px", gap: 14 }}>
      <div style={{ display: "flex", gap: 8 }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} style={{ width: 13, height: 13, borderRadius: 999, background: c }} />
        ))}
      </div>
      <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
        <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 8, padding: "6px 18px", minWidth: 360, textAlign: "center", fontFamily: MONO, fontSize: 15, color: C.muted }}>
          {url}
        </div>
      </div>
      <div style={{ width: 50 }} />
    </div>
    {children}
  </div>
);
