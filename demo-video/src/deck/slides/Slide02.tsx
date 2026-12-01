import React from "react";
import { D, MONO } from "../../theme";
import { DeckFrame, Card, Num } from "../kit";

export const Slide02: React.FC = () => (
  <DeckFrame no="01" kicker="The opportunity" page={2}
    title={<>A real yield, <span style={{ color: D.blue }}>locked away</span></>}
    subtitle="Mexican exporters ship to creditworthy US buyers, then wait 90 days to be paid. Financing that gap is a high-return, short-duration asset — but institutions can't touch it. They can't originate it, and can't price the default risk of a thin-file Mexican supplier.">
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 30 }}>
      <Card delay={14} accent={D.green} pad={34}>
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: 1.4, textTransform: "uppercase", color: D.muted }}>The asset</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 12 }}>
          <div style={{ fontFamily: MONO, fontSize: 92, fontWeight: 700, color: D.green, lineHeight: 1 }}>
            ~<Num to={3} delay={20} suffix="%" />
          </div>
          <div style={{ fontFamily: MONO, fontSize: 22, color: D.muted }}>/ 90-day cycle</div>
        </div>
        <div style={{ fontSize: 18, color: D.ink2, marginTop: 18, lineHeight: 1.5 }}>
          Gross spread on a self-liquidating receivable — a short-duration claim on a US buyer,
          government-verified via CFDI. Low-teens unlevered, before any leverage.
        </div>
      </Card>

      <Card delay={24} accent={D.amber} pad={34}>
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: 1.4, textTransform: "uppercase", color: D.muted }}>Why it stays cheap</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 12 }}>
          <div style={{ fontFamily: MONO, fontSize: 92, fontWeight: 700, color: D.amber, lineHeight: 1 }}>
            <Num to={4.4} delay={30} decimals={1} suffix="%" />
          </div>
        </div>
        <div style={{ fontSize: 18, color: D.ink2, marginTop: 18, lineHeight: 1.5 }}>
          of MX SMBs get bank credit — banks won't lend to thin-file suppliers, so the spread
          stays fat. The yield exists; the rail to capture it didn't.
        </div>
      </Card>
    </div>
  </DeckFrame>
);
