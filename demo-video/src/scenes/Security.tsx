import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, FONT, MONO } from "../theme";
import { Card, Eyebrow, Pill, Check, useRise } from "../ui";

// Shared timing so the trust meter and each row flip to "pass" on the same frame.
const passAt = (i: number) => 26 + i * 9 + 16;

const CHECKS = [
  { label: "Identity & tax ID (RFC)", src: "SAT registry" },
  { label: "Fiscal standing — SAT Vigente", src: "SAT CFDI status" },
  { label: "EFOS / 69-B blacklist screen", src: "SAT Art. 69-B" },
  { label: "Sanctions & PEP screen", src: "OFAC / UN / EU" },
  { label: "Beneficial ownership (UBO)", src: "Legal rep INE" },
  { label: "Settlement account (CLABE)", src: "AMINA virtual IBAN" },
];

const Row: React.FC<{ label: string; src: string; i: number }> = ({ label, src, i }) => {
  const frame = useCurrentFrame();
  const appear = useRise(26 + i * 9, 10);
  // dot transitions running(blue spinner) -> pass(mint), in lockstep with the meter
  const isPass = frame >= passAt(i);
  return (
    <div
      style={{
        ...appear,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "12px 0",
        borderBottom: `1px solid ${C.line}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {isPass ? (
          <Check size={24} />
        ) : (
          <span style={{ width: 24, height: 24, borderRadius: 999, border: `3px solid ${C.blue}`, borderTopColor: "transparent" }} />
        )}
        <div>
          <div style={{ fontSize: 19, color: C.ink, fontWeight: 600 }}>{label}</div>
          <div style={{ fontFamily: MONO, fontSize: 13, color: C.muted, marginTop: 2 }}>{src}</div>
        </div>
      </div>
      <span style={{ fontFamily: MONO, fontSize: 15, color: isPass ? C.mint : C.muted }}>
        {isPass ? "pass" : "checking…"}
      </span>
    </div>
  );
};

export const Security: React.FC = () => {
  const frame = useCurrentFrame();
  const head = useRise(2);
  const cred = useRise(70);
  const credGlow = interpolate(frame, [passAt(5), passAt(5) + 18], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const passed = [0, 1, 2, 3, 4, 5].filter((i) => frame >= passAt(i)).length;

  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, padding: "70px 90px" }}>
      <div style={{ ...head }}>
        <Eyebrow>Security · exporter KYC · XLS-70</Eyebrow>
        <div style={{ fontSize: 46, fontWeight: 700, color: C.ink, marginTop: 8, letterSpacing: -1 }}>
          Verified before a peso moves
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.25fr 1fr", gap: 26, marginTop: 34 }}>
        <Card>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <Eyebrow color={C.ink2}>Verification checks</Eyebrow>
            <Pill bg={passed >= 6 ? C.mintBg : C.blueBg} fg={passed >= 6 ? C.mintDeep : C.blue} dot>
              {passed}/6 passed
            </Pill>
          </div>
          {CHECKS.map((c, i) => (
            <Row key={c.label} label={c.label} src={c.src} i={i} />
          ))}
        </Card>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {/* Trust meter */}
          <Card>
            <Eyebrow color={C.ink2}>Trust meter</Eyebrow>
            <div style={{ fontSize: 30, fontWeight: 700, color: passed >= 6 ? C.mint : C.amber, marginTop: 8 }}>
              {passed >= 6 ? "Fully verified" : "Verifying…"}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: 12,
                    borderRadius: 999,
                    background: i < passed ? C.mint : C.panel2,
                  }}
                />
              ))}
            </div>
          </Card>

          {/* On-chain credential */}
          <Card
            style={{
              ...cred,
              background: passed >= 6 ? C.mintBg : C.surface,
              borderColor: passed >= 6 ? C.mint : C.line,
              boxShadow: `0 0 ${40 * credGlow}px -6px rgba(14,158,122,${0.55 * credGlow})`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Check size={30} bg={passed >= 6 ? C.mintDeep : C.muted} />
              <div style={{ fontSize: 22, fontWeight: 700, color: C.ink }}>
                EXPORTER_KYC credential
              </div>
            </div>
            <div style={{ fontSize: 17, color: C.ink2, marginTop: 12, lineHeight: 1.5 }}>
              A public, verifiable attestation written to the XRP Ledger — the lending
              pool checks it on-chain before funding.
            </div>
            <div style={{ fontFamily: MONO, fontSize: 14, color: C.mintDeep, marginTop: 14 }}>
              XLS-70 · CredentialCreate → accepted ✓
            </div>
          </Card>
        </div>
      </div>
    </AbsoluteFill>
  );
};
