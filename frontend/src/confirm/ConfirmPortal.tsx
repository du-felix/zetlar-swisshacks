import { useEffect, useState } from "react";
import { getConfirmDoc, signConfirmation, type ConfirmDocument } from "../dashboard/data/api";

// Standalone, fiat-only confirmation page. The buyer / bank reach it via their
// signing link. Deliberately shows NO blockchain concepts.
export function ConfirmPortal({ token }: { token: string }) {
  const [doc, setDoc] = useState<ConfirmDocument | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    getConfirmDoc(token).then(setDoc).catch((e) => setError(String(e.message ?? e)));
  }, [token]);

  async function act(decision: "sign" | "decline") {
    try {
      const r = await signConfirmation(token, name, decision);
      setDone(r.status);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  }

  if (error) return <div style={wrap}><ZetlarHeader /><h2>Confirmation</h2><p style={{ color: "#b91c1c" }}>{error}</p></div>;
  if (!doc) return <div style={wrap}><ZetlarHeader />Loading…</div>;
  if (done) {
    return (
      <div style={wrap}>
        <ZetlarHeader />
        <h2>Thank you</h2>
        <p>Your response has been recorded ({done.replace(/_/g, " ")}).</p>
      </div>
    );
  }

  const d = doc.document;
  const alreadySigned = doc.signed[doc.role];
  return (
    <div style={wrap}>
      <ZetlarHeader />
      <h2>Receivable confirmation</h2>
      <p style={{ color: "#475569" }}>You are confirming as the <strong>{doc.role}</strong>.</p>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "16px 0" }}>
        <tbody>
          <Row k="Invoice" v={d.reference} />
          <Row k="Buyer" v={d.buyer_name} />
          <Row k="Seller" v={d.seller_name} />
          <Row k="Amount" v={`${d.amount} ${d.currency}`} />
          <Row k="Due date" v={d.due_date ?? "On agreed terms"} />
        </tbody>
      </table>
      <pre style={{ whiteSpace: "pre-wrap", background: "#f8fafc", padding: 12, borderRadius: 8, fontSize: 13 }}>
        {d.text}
      </pre>
      {alreadySigned ? (
        <p style={{ color: "#16a34a" }}>You have already signed this confirmation.</p>
      ) : (
        <>
          <input
            placeholder="Your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ width: "100%", padding: 10, margin: "8px 0", borderRadius: 8, border: "1px solid #cbd5e1" }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => act("sign")} disabled={!name.trim()} style={btnPrimary}>
              Confirm &amp; sign
            </button>
            <button onClick={() => act("decline")} style={btnGhost}>Decline</button>
          </div>
        </>
      )}
    </div>
  );
}

function ZetlarHeader() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 18 }}>
      <svg width="28" height="28" viewBox="0 0 360 360" style={{ borderRadius: 7, display: "block" }} role="img" aria-label="Zetlar">
        <rect x="6" y="6" width="348" height="348" rx="82" fill="#0C0E0B" stroke="#23271F" strokeWidth="2" />
        <g transform="translate(32,98) scale(0.82)" fill="none" stroke="#F3F0E8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M70 30 C52 30 54 48 54 64 C54 86 44 92 30 100 C44 108 54 114 54 136 C54 152 52 170 70 170" strokeWidth="12" />
          <path d="M290 30 C308 30 306 48 306 64 C306 86 316 92 330 100 C316 108 306 114 306 136 C306 152 308 170 290 170" strokeWidth="12" />
          <path d="M118 58 H238 L118 142 H238" strokeWidth="18" />
        </g>
        <path transform="translate(32,98) scale(0.82)" d="M112 100 H244" stroke="#0C0E0B" strokeWidth="13" fill="none" />
      </svg>
      <span style={{ fontSize: 17, fontWeight: 600, letterSpacing: "-0.01em", color: "#11140E" }}>
        <span style={{ fontWeight: 700, color: "#0e9e7a" }}>{"{"}</span> zetlar <span style={{ fontWeight: 700, color: "#0e9e7a" }}>{"}"}</span>
      </span>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td style={{ padding: "6px 8px", color: "#64748b" }}>{k}</td>
      <td style={{ padding: "6px 8px", fontWeight: 600 }}>{v}</td>
    </tr>
  );
}

const wrap: React.CSSProperties = {
  maxWidth: 560, margin: "48px auto", padding: 24, background: "#fff",
  borderRadius: 12, boxShadow: "0 1px 3px rgba(0,0,0,0.1)", fontFamily: "system-ui, sans-serif",
};
const btnPrimary: React.CSSProperties = {
  padding: "10px 16px", background: "#1d4ed8", color: "#fff", border: 0, borderRadius: 8, cursor: "pointer",
};
const btnGhost: React.CSSProperties = {
  padding: "10px 16px", background: "#f1f5f9", color: "#334155", border: 0, borderRadius: 8, cursor: "pointer",
};
