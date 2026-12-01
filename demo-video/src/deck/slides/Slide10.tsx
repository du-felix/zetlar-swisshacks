import React from "react";
import { D, FONT } from "../../theme";
import { DeckFrame, usePop, useRise } from "../kit";

const MEMBERS = ["Name", "Name", "Name", "Name", "Name"];

export const Slide10: React.FC = () => {
  const note = useRise(60, 12);
  return (
    <DeckFrame no="09" kicker="Team" page={10}
      title={<>We are <span style={{ color: D.blue }}>team unicorn</span> 🦄</>}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 40 }}>
        <div style={{ display: "flex", gap: 44, justifyContent: "center" }}>
          {MEMBERS.map((m, i) => {
            const pop = usePop(14 + i * 8);
            return (
              <div key={i} style={{ ...pop, display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
                <div style={{
                  width: 168, height: 168, borderRadius: 999,
                  background: `linear-gradient(150deg, ${D.blue2}, ${D.navy})`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  boxShadow: "0 26px 50px -26px rgba(22,30,69,0.6)",
                }}>
                  <svg width="84" height="84" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="8" r="4" fill="#ffffff" opacity="0.92" />
                    <path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" fill="#ffffff" opacity="0.92" />
                  </svg>
                </div>
                <div style={{ fontFamily: FONT, fontSize: 24, fontWeight: 700, color: D.ink }}>{m}</div>
              </div>
            );
          })}
        </div>
        <div style={{ ...note, fontSize: 18, color: D.faint, fontFamily: FONT }}>
          Add your team photo — drop <span style={{ fontFamily: "monospace", color: D.muted }}>team.jpg</span> into <span style={{ fontFamily: "monospace", color: D.muted }}>/pitch</span>
        </div>
      </div>
    </DeckFrame>
  );
};
