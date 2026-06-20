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

  if (error) return <div style={wrap}><h2>Confirmation</h2><p style={{ color: "#b3402f" }}>{error}</p></div>;
  if (!doc) return <div style={wrap}>Loading…</div>;
  if (done) {
    return (
      <div style={wrap}>
        <h2>Thank you</h2>
        <p>Your response has been recorded ({done.replace(/_/g, " ")}).</p>
      </div>
    );
  }

  const d = doc.document;
  const alreadySigned = doc.signed[doc.role];
  return (
    <div style={wrap}>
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
  padding: "11px 18px", background: "#2f6bff", color: "#fff", border: 0, borderRadius: 10, cursor: "pointer",
  fontWeight: 600, fontSize: 14, boxShadow: "0 10px 22px -10px rgba(47,107,255,0.7)",
};
const btnGhost: React.CSSProperties = {
  padding: "11px 18px", background: "#eef2f8", color: "#3a4256", border: "1px solid #e4e9f2", borderRadius: 10, cursor: "pointer",
  fontWeight: 500, fontSize: 14,
};
