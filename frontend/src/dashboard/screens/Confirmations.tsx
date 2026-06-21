import { AlertCircle, Copy, ExternalLink, Loader2, Mail, MailCheck } from "lucide-react";
import { Panel, Pill } from "../components/primitives";
import { listConfirmationOutbox, type OutboxEmail } from "../data/api";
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
          No confirmation requests sent yet. They appear here once a seller requests confirmation on an invoice.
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
