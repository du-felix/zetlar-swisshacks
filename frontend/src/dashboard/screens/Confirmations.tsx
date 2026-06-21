import { useState } from "react";
import { AlertCircle, Copy, ExternalLink, Loader2, Mail, MailCheck, Send } from "lucide-react";
import { Panel, Pill } from "../components/primitives";
import { listConfirmationOutbox, listInvoices, openConfirmation, type ConfirmationMode, type OutboxEmail } from "../data/api";
import { useAsync } from "../data/useApi";
import { dateShort, usd } from "../lib/format";

const STATUS_TONE: Record<string, "mint" | "amber" | "coral" | "muted"> = {
  confirmed: "mint",
  partially_signed: "amber",
  pending: "muted",
  declined: "coral",
  expired: "coral",
};

function groupByInvoice(emails: OutboxEmail[]) {
  const map = new Map<string, OutboxEmail[]>();
  for (const e of emails) {
    const list = map.get(e.invoice_reference) ?? [];
    list.push(e);
    map.set(e.invoice_reference, list);
  }
  return [...map.entries()];
}

export function Confirmations() {
  const { data, loading, error, refetch } = useAsync(() => listConfirmationOutbox());
  const emails = data?.emails ?? [];
  const groups = groupByInvoice(emails);

  // Invoices the operator can still send signing requests for (not already in the outbox).
  const { data: invData, refetch: refetchInvoices } = useAsync(() => listInvoices({ status: "draft,financed" }));
  const requestedRefs = new Set(emails.map((e) => e.invoice_reference));
  const candidates = (invData?.results ?? []).filter((i) => !requestedRefs.has(i.reference));

  const [selId, setSelId] = useState<number | "">("");
  const [mode, setMode] = useState<ConfirmationMode>("buyer_and_bank");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  async function generate() {
    if (selId === "") return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await openConfirmation(Number(selId), mode);
      setSelId("");
      await Promise.all([refetch(), refetchInvoices()]);
      setMsg({ tone: "ok", text: `Sent ${r.emails.length} signing request${r.emails.length === 1 ? "" : "s"} — links are below.` });
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Could not generate the signing requests." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Panel className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-z-mint/10 text-z-mint">
          <Mail className="size-4" />
        </span>
        <div>
          <div className="text-[14px] font-semibold text-z-ink">Confirmation outbox</div>
          <p className="mt-0.5 text-[12.5px] text-z-muted">
            Every signing request sent to a counterparty, with its link. You hold all the codes here —
            the seller only sees that the requests went out.
          </p>
        </div>
      </Panel>

      {/* Operator can generate the links itself — no need to wait for the seller. */}
      <Panel className="space-y-3">
        <div className="text-[13px] font-semibold text-z-ink">Send a signing request</div>
        <p className="text-[12.5px] text-z-muted">
          Pick an invoice that still needs confirmation and dispatch the buyer (and bank) their signing links.
          The links then appear in the outbox below.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selId}
            onChange={(e) => setSelId(e.target.value === "" ? "" : Number(e.target.value))}
            disabled={busy || candidates.length === 0}
            className="min-w-[220px] max-w-full rounded-lg border border-z-line bg-z-surface px-2.5 py-1.5 text-[12.5px] text-z-ink disabled:opacity-60"
          >
            <option value="">{candidates.length === 0 ? "No invoices awaiting a request" : "Select an invoice…"}</option>
            {candidates.map((i) => (
              <option key={i.id} value={i.id}>{i.reference} · {i.debtor_name} · {usd(Number(i.amount))}</option>
            ))}
          </select>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as ConfirmationMode)}
            disabled={busy}
            className="rounded-lg border border-z-line bg-z-surface px-2.5 py-1.5 text-[12.5px] text-z-ink disabled:opacity-60"
          >
            <option value="buyer_and_bank">Buyer + bank</option>
            <option value="buyer_only">Buyer only</option>
          </select>
          <button
            onClick={generate}
            disabled={busy || selId === ""}
            className="inline-flex items-center gap-1.5 rounded-lg bg-z-mint/10 px-3 py-1.5 text-[12.5px] font-medium text-z-mint transition-colors hover:bg-z-mint/15 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Send signing links
          </button>
          {msg && (
            <span className={msg.tone === "ok" ? "text-[12px] text-z-mint" : "text-[12px] text-z-coral"}>{msg.text}</span>
          )}
        </div>
      </Panel>

      {loading ? (
        <Panel className="grid place-items-center py-16 text-z-muted">
          <Loader2 className="size-5 animate-spin" />
        </Panel>
      ) : error ? (
        <Panel className="grid place-items-center gap-3 py-14 text-center">
          <AlertCircle className="size-6 text-z-coral" />
          <p className="text-[13.5px] text-z-muted">Could not load the outbox.</p>
          <button onClick={refetch} className="text-[13px] text-z-mint hover:underline">Retry</button>
        </Panel>
      ) : groups.length === 0 ? (
        <Panel className="grid place-items-center py-16 text-center text-[13.5px] text-z-muted">
          No confirmation requests sent yet. Use “Send a signing request” above, or a seller can request confirmation on an invoice.
        </Panel>
      ) : (
        <div className="space-y-4">
          {groups.map(([ref, rows]) => {
            const head = rows[0];
            return (
              <Panel key={ref} pad={false} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-z-line/50 px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[12.5px] text-z-ink">{ref}</span>
                    <span className="text-[12.5px] text-z-muted">{head.seller_name} → {head.buyer_name}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="tnum text-[13px] font-semibold text-z-ink">{usd(Number(head.amount))}</span>
                    <Pill tone={STATUS_TONE[head.confirmation_status] ?? "muted"} dot>
                      {head.confirmation_status.replace(/_/g, " ")}
                    </Pill>
                  </div>
                </div>
                <ul className="divide-y divide-z-line/50">
                  {rows.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={e.signed ? "text-z-mint" : "text-z-muted"}>
                          {e.signed ? <MailCheck className="size-4" /> : <Mail className="size-4" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] text-z-ink">
                            <span className="capitalize">{e.role}</span> · {e.to_name}
                          </div>
                          <div className="truncate font-mono text-[11.5px] text-z-muted">{e.to_email}</div>
                          {e.signed && e.signer_name && (
                            <div className="text-[11.5px] text-z-mint">
                              Signed by {e.signer_name}{e.signed_at ? ` · ${dateShort(e.signed_at)}` : ""}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Pill tone={e.signed ? "mint" : "muted"}>{e.signed ? "Signed" : "Awaiting signature"}</Pill>
                        <span className="hidden text-[11.5px] text-z-muted sm:inline">{dateShort(e.sent_at)}</span>
                        <button
                          onClick={() => navigator.clipboard?.writeText(e.link)}
                          title="Copy signing link"
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-z-muted ring-1 ring-z-line transition-colors hover:bg-black/[0.04]"
                        >
                          Copy link <Copy className="size-3" />
                        </button>
                        <a
                          href={e.link}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-z-mint/10 px-2.5 py-1.5 text-[12px] font-medium text-z-mint transition-colors hover:bg-z-mint/15"
                        >
                          Open signing link <ExternalLink className="size-3" />
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
