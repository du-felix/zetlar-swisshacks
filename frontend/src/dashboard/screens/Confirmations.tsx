import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, ExternalLink, Link2, Loader2, RefreshCw } from "lucide-react";
import { Panel, Pill } from "../components/primitives";
import { usd } from "../lib/format";
import { listOpenConfirmations, type OpenConfirmationRow } from "../data/api";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  partially_signed: "Partially signed",
};

function SignerBlock({
  role,
  name,
  signedAt,
  link,
}: {
  role: string;
  name: string;
  signedAt: string | null;
  link: string;
}) {
  const copy = () => navigator.clipboard?.writeText(link);
  return (
    <div className="rounded-lg bg-black/[0.025] px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold text-z-ink">{role}</span>
        {signedAt ? (
          <span className="inline-flex items-center gap-1 text-[11.5px] text-z-mint">
            <Check className="size-3.5" /> signed
          </span>
        ) : (
          <span className="text-[11.5px] text-z-muted">· pending</span>
        )}
      </div>
      <div className="mt-1 text-[11.5px] text-z-muted">
        {signedAt ? `${name || "—"} · ${new Date(signedAt).toLocaleDateString()}` : "Awaiting signature"}
      </div>
      <div className="mt-2 flex gap-2">
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-z-blue ring-1 ring-z-blue/30 hover:bg-z-blue/10"
        >
          <ExternalLink className="size-3" /> Open signer's view
        </a>
        <button
          onClick={copy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-z-muted ring-1 ring-black/10 hover:bg-black/[0.04]"
        >
          <Link2 className="size-3" /> Copy link
        </button>
      </div>
    </div>
  );
}

export function Confirmations() {
  const [rows, setRows] = useState<OpenConfirmationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await listOpenConfirmations());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load confirmations");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-[13px] text-z-muted">
          {rows ? `${rows.length} awaiting sign-off` : "—"}
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] text-z-muted ring-1 ring-black/10 hover:bg-black/[0.04] disabled:opacity-50"
        >
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Refresh
        </button>
      </div>

      {error && (
        <Panel className="flex items-center gap-2 py-4 text-z-coral">
          <AlertCircle className="size-4" /> {error}
        </Panel>
      )}

      {!error && rows === null && (
        <Panel className="flex items-center justify-center gap-2 py-16 text-z-muted">
          <Loader2 className="size-4 animate-spin" /> Loading confirmations…
        </Panel>
      )}

      {!error && rows && rows.length === 0 && (
        <Panel className="py-16 text-center text-z-muted">No confirmations awaiting signatures.</Panel>
      )}

      {!error &&
        rows &&
        rows.map((r) => (
          <Panel key={r.invoice.id} className="space-y-3 p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[14px] font-semibold text-z-ink">{r.invoice.reference}</div>
                <div className="mt-0.5 text-[12.5px] text-z-muted">
                  {r.invoice.debtor_name} → {r.invoice.creditor_name}
                </div>
                <div className="mt-0.5 text-[12.5px] text-z-muted">
                  {usd(Number(r.invoice.amount))} {r.invoice.currency}
                  {r.invoice.due_date ? ` · due ${r.invoice.due_date}` : ""}
                </div>
              </div>
              <Pill tone={r.confirmation.status === "partially_signed" ? "amber" : "muted"}>
                {STATUS_LABEL[r.confirmation.status] ?? r.confirmation.status}
              </Pill>
            </div>
            <div className={`grid gap-3 ${r.confirmation.bank_required ? "sm:grid-cols-2" : ""}`}>
              <SignerBlock
                role="Buyer"
                name={r.confirmation.buyer_signer_name}
                signedAt={r.confirmation.buyer_signed_at}
                link={r.buyer_link}
              />
              {r.confirmation.bank_required && (
                <SignerBlock
                  role="Bank"
                  name={r.confirmation.bank_signer_name}
                  signedAt={r.confirmation.bank_signed_at}
                  link={r.bank_link}
                />
              )}
            </div>
          </Panel>
        ))}
    </div>
  );
}
