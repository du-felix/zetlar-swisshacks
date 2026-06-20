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

  if (error) return <div style={wrap}><ZetlarHeader /><h2>Confirmation</h2><p style={{ color: "#b3402f" }}>{error}</p></div>;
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
      <p style={{ color: "#5b6478" }}>You are confirming as the <strong>{doc.role}</strong>.</p>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "16px 0" }}>
        <tbody>
          <Row k="Invoice" v={d.reference} />
          <Row k="Buyer" v={d.buyer_name} />
          <Row k="Seller" v={d.seller_name} />
          <Row k="Amount" v={`${d.amount} ${d.currency}`} />
          <Row k="Due date" v={d.due_date ?? "On agreed terms"} />
        </tbody>
      </table>
      <pre style={{ whiteSpace: "pre-wrap", background: "#f5f7fb", padding: 12, borderRadius: 10, fontSize: 13, border: "1px solid #e4e9f2" }}>
        {d.text}
      </pre>
      {alreadySigned ? (
        <p style={{ color: "#2f7d5d" }}>You have already signed this confirmation.</p>
      ) : (
        <>
          <input
            placeholder="Your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ width: "100%", padding: 10, margin: "8px 0", borderRadius: 10, border: "1px solid #e4e9f2" }}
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
        <rect x="6" y="6" width="348" height="348" rx="100" fill="#161E45" />
        <g transform="translate(28,86) scale(0.86)" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M70 22 C52 22 54 42 54 60 C54 84 44 92 30 102 C44 112 54 120 54 144 C54 162 52 182 70 182" stroke="#5468F2" strokeWidth="13" />
          <path d="M290 22 C308 22 306 42 306 60 C306 84 316 92 330 102 C316 112 306 120 306 144 C306 162 308 182 290 182" stroke="#5468F2" strokeWidth="13" />
          <path d="M118 46 H238 L118 158 H238" stroke="#fff" strokeWidth="24" />
        </g>
      </svg>
      <span style={{ fontFamily: "'Archivo Variable', system-ui, sans-serif", fontSize: 19, fontWeight: 800, letterSpacing: "-0.04em", color: "#161E45", display: "inline-flex", alignItems: "center", gap: 3 }}>
        <span style={{ color: "#3A53E0" }}>{"{"}</span>zetlar<span style={{ color: "#3A53E0" }}>{"}"}</span>
      </span>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td style={{ padding: "7px 8px", color: "#5b6478", borderTop: "1px solid #e4e9f2" }}>{k}</td>
      <td style={{ padding: "7px 8px", fontWeight: 600, borderTop: "1px solid #e4e9f2", textAlign: "right" }}>{v}</td>
    </tr>
  );
}

const wrap: React.CSSProperties = {
  maxWidth: 560, margin: "56px auto", padding: 28, background: "#fff",
  borderRadius: 18, boxShadow: "0 1px 2px rgba(20,22,30,0.05), 0 22px 52px -28px rgba(20,22,30,0.35)",
  border: "1px solid #e4e9f2", color: "#131726",
  fontFamily: "'Geist Variable', system-ui, sans-serif",
};
const btnPrimary: React.CSSProperties = {
  padding: "11px 18px", background: "#3a53e0", color: "#fff", border: 0, borderRadius: 10, cursor: "pointer",
  fontWeight: 600, fontSize: 14, boxShadow: "0 10px 22px -10px rgba(58,83,224,0.7)",
};
const btnGhost: React.CSSProperties = {
  padding: "11px 18px", background: "#eef2f8", color: "#3a4256", border: "1px solid #e4e9f2", borderRadius: 10, cursor: "pointer",
  fontWeight: 500, fontSize: 14,
};
