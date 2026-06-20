import { ArrowLeftRight, Banknote, CheckCircle2, Coins, ExternalLink, FileCheck2, ShieldCheck, type LucideIcon } from "lucide-react";
import type { ApiInvoice } from "../../dashboard/data/api";
import { useLang } from "../i18n";

const TX = "https://devnet.xrpl.org/transactions/";

interface Step {
  icon: LucideIcon;
  title: string;
  sub: string;
  hash?: string;
  meta?: string;
}

/**
 * "Show the rails" — flips the invisible-crypto story open. The exporter sees a
 * bank payout; this reveals the XRPL reality underneath (mint → vault advance →
 * FX → settlement), each step linking to the transaction on the explorer.
 */
export function RailsReveal({ invoice }: { invoice: ApiInvoice }) {
  const { t } = useLang();
  const r = t.rails;

  const steps: Step[] = [];
  // The invoice itself, anchored on-chain: public integrity hash, encrypted body.
  if (invoice.attestation_tx_hash) {
    steps.push({
      icon: ShieldCheck,
      title: "Invoice anchored on-chain",
      sub: "Encrypted invoice committed to a shared ledger — public hash, private contents. Kills double-pledging.",
      hash: invoice.attestation_tx_hash,
      meta: invoice.attestation_hash ? `sha256 ${invoice.attestation_hash.slice(0, 16)}…` : undefined,
    });
  }
  // The financing contract, offered to the US buyer — and whether they accepted it on-chain.
  if (invoice.contract_tx_hash) {
    steps.push({
      icon: FileCheck2,
      title: invoice.contract_accepted ? "Contract accepted by buyer" : "Financing contract offered",
      sub: invoice.contract_accepted
        ? "The US buyer accepted the contract on-chain (XLS-70) — a trust-minimised agreement."
        : "Offered to the US buyer as an on-chain credential — awaiting their acceptance.",
      hash: invoice.contract_accepted ? invoice.contract_accept_tx_hash : invoice.contract_tx_hash,
      meta: invoice.contract_hash ? `sha256 ${invoice.contract_hash.slice(0, 16)}…` : undefined,
    });
  }
  if (invoice.receivable_mint_tx_hash || invoice.receivable_mpt_id) {
    steps.push({ icon: Coins, title: r.mintTitle, sub: r.mintSub, hash: invoice.receivable_mint_tx_hash, meta: invoice.receivable_mpt_id });
  }
  if (invoice.financing_tx_hash) {
    steps.push({ icon: Banknote, title: r.advanceTitle, sub: r.advanceSub, hash: invoice.financing_tx_hash, meta: invoice.loan_id });
  }
  if (invoice.fx_tx_hash) {
    steps.push({ icon: ArrowLeftRight, title: r.fxTitle, sub: r.fxSub.replace("{rate}", invoice.fx_rate ?? "—"), hash: invoice.fx_tx_hash });
  }
  if (invoice.settlement_tx_hash) {
    steps.push({ icon: CheckCircle2, title: r.settleTitle, sub: r.settleSub, hash: invoice.settlement_tx_hash });
  }

  if (steps.length === 0) {
    return (
      <div className="z-dissolve rounded-xl border border-bank-line bg-bank-soft px-4 py-3 text-center text-[12.5px] text-bank-muted">
        {r.pending}
      </div>
    );
  }

  return (
    <div className="z-dissolve rounded-xl border border-white/10 bg-[#0c1322] p-4 text-left">
      <div className="mb-3 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-white/45">
        <span className="z-live-dot inline-block size-1.5 rounded-full bg-[#34d399]" /> {r.title}
      </div>
      <ol>
        {steps.map((s, i) => {
          const Icon = s.icon;
          const last = i === steps.length - 1;
          return (
            <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
              {!last && <span className="absolute left-[15px] top-9 h-[calc(100%-2.25rem)] w-px bg-white/12" />}
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#34d399]/15 text-[#34d399] ring-1 ring-inset ring-[#34d399]/30">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-white">{s.title}</div>
                <div className="text-[12px] leading-snug text-white/55">{s.sub}</div>
                {s.meta && <div className="mt-0.5 truncate font-mono text-[11px] text-white/35">{s.meta}</div>}
                {s.hash && (
                  <a href={`${TX}${s.hash}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-sky-300 hover:text-sky-200 hover:underline">
                    {s.hash.slice(0, 16)}… <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
