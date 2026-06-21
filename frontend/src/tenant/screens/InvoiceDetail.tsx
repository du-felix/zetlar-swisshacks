import { useEffect, useState } from "react";
import { AlertCircle, Check, ChevronLeft, CircleCheck, Clock, Coins, ExternalLink, Layers, Loader2, Lock, Mail, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { BankButton, BankCard } from "../components/bank";
import { RailsReveal } from "../components/RailsReveal";
import { getTenant } from "../../dashboard/data/mock";
import { acceptContract, financeInvoice, listInvoices, underwrite, openConfirmation, getConfirmation, tokenizeInvoice, claimCollateral, releaseCollateral, type ApiInvoice, type ConfirmationStatus, type ConfirmationMode, type EmailReceipt, type FinanceResult, type UnderwriteResult } from "../../dashboard/data/api";
import { mapStatus, STATUS_LABEL_EN, STATUS_LABEL_ES, type DisplayStatus } from "../../dashboard/data/clients";
import { useAsync } from "../../dashboard/data/useApi";
import { EXPLORER, shortHash, usd } from "../../dashboard/lib/format";
import { useLang } from "../i18n";
import type { TenantRoute } from "../TenantApp";

const tone: Record<DisplayStatus, string> = {
  submitted: "bg-bank-amberbg text-bank-amber",
  advanced: "bg-bank-mintbg text-bank-mint",
  repaid: "bg-bank-mintbg text-bank-mint",
  cancelled: "bg-bank-dangerbg text-bank-danger",
};

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[14px] text-bank-muted">{label}</span>
      <span className={cn("tnum text-[14.5px] font-medium", muted ? "text-bank-muted" : "text-bank-ink")}>{value}</span>
    </div>
  );
}

/** The invisible-crypto toggle: bank view by default, on-chain reality on demand. */
function RailsBlock({ invoice }: { invoice: ApiInvoice }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const hasRails = Boolean(
    invoice.financing_tx_hash || invoice.receivable_mint_tx_hash || invoice.receivable_mpt_id ||
    invoice.settlement_tx_hash || invoice.attestation_tx_hash || invoice.contract_tx_hash,
  );
  if (!hasRails) return null;
  return (
    <div className="space-y-2">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-bank-line bg-bank-surface px-4 py-2.5 text-[13px] font-medium text-bank-ink transition-colors hover:bg-bank-soft"
      >
        <Layers className="size-4 text-bank-mint" /> {open ? t.rails.hide : t.rails.show}
      </button>
      {!open && <p className="text-center text-[12px] text-bank-muted">{t.rails.caption}</p>}
      {open && <RailsReveal invoice={invoice} />}
    </div>
  );
}

/**
 * Compact collateral control: tokenize the receivable into fractional shares and
 * pledge a slice to the pool as on-chain collateral, then release (repaid) or
 * claim (defaulted). "Kept" is the exporter's retained interest in the invoice.
 * Secondary by design — sits beneath the financing summary.
 */
function CollateralBlock({
  invoice,
  onUpdate,
}: {
  invoice: ApiInvoice;
  onUpdate: (inv: ApiInvoice) => void;
}) {
  const [busy, setBusy] = useState<"tokenize" | "release" | "claim" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cs = invoice.collateral_status ?? "none";

  const run = async (
    action: "tokenize" | "release" | "claim",
    fn: () => Promise<{ invoice: ApiInvoice }>,
  ) => {
    setBusy(action);
    setError(null);
    try {
      const res = await fn();
      onUpdate(res.invoice);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Collateral action failed");
    } finally {
      setBusy(null);
    }
  };

  const pledged = Number(invoice.pledged_shares ?? 0);
  const retained = Number(invoice.retained_shares ?? 0);
  const total = Number(invoice.total_shares ?? 0) || pledged + retained;
  const pledgedPct = total > 0 ? (pledged / total) * 100 : 0;

  const terminalTx =
    cs === "claimed" || cs === "released" ? invoice.collateral_tx_hash : undefined;

  return (
    <BankCard className="px-5 py-4">
      <div className="flex items-start gap-2.5">
        <Coins className="mt-0.5 size-4 shrink-0 text-bank-mint" />
        <div className="flex-1 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13.5px] font-semibold text-bank-ink">Collateral</div>
            {cs === "released" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-bank-mintbg px-2.5 py-1 text-[12px] font-medium text-bank-mint">
                <Check className="size-3.5" /> Released
              </span>
            )}
            {cs === "claimed" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-bank-dangerbg px-2.5 py-1 text-[12px] font-medium text-bank-danger">
                <Check className="size-3.5" /> Claimed
              </span>
            )}
          </div>

          {cs === "none" && (
            <>
              <div className="text-[12.5px] text-bank-muted">
                Mint this receivable into fractional shares and pledge a slice to the pool as
                on-chain collateral.
              </div>
              {error && (
                <div className="rounded-lg bg-bank-dangerbg px-3 py-2 text-[12.5px] text-bank-danger">{error}</div>
              )}
              <BankButton
                className="w-full"
                disabled={busy !== null}
                onClick={() => run("tokenize", () => tokenizeInvoice(invoice.id))}
              >
                {busy === "tokenize" ? (
                  <><Loader2 className="size-4 animate-spin" /> Pledging…</>
                ) : (
                  <>Tokenize &amp; pledge as collateral</>
                )}
              </BankButton>
            </>
          )}

          {cs === "pledged" && (
            <>
              {/* Pledged / Kept split */}
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-bank-soft">
                <div className="h-full bg-bank-mint" style={{ width: `${pledgedPct}%` }} />
                <div className="h-full bg-bank-blue/40" style={{ width: `${100 - pledgedPct}%` }} />
              </div>
              <div className="flex justify-between font-mono text-[11px] text-bank-muted">
                <span><span className="text-bank-mint">●</span> Pledged {pledged.toLocaleString()}</span>
                <span><span className="text-bank-blue">●</span> Kept {retained.toLocaleString()} (your interest)</span>
              </div>
              {invoice.token_issuance_id && (
                <div className="flex items-center justify-between gap-2 text-[11.5px] text-bank-muted">
                  <span>Receivable token</span>
                  <span className="font-mono">{shortHash(invoice.token_issuance_id)}</span>
                </div>
              )}
              {error && (
                <div className="rounded-lg bg-bank-dangerbg px-3 py-2 text-[12.5px] text-bank-danger">{error}</div>
              )}
              <div className="flex gap-2">
                <BankButton
                  variant="secondary"
                  className="flex-1"
                  disabled={busy !== null}
                  onClick={() => run("release", () => releaseCollateral(invoice.id))}
                >
                  {busy === "release" ? <><Loader2 className="size-4 animate-spin" /> …</> : <>Release (repaid)</>}
                </BankButton>
                <BankButton
                  variant="secondary"
                  className="flex-1"
                  disabled={busy !== null}
                  onClick={() => run("claim", () => claimCollateral(invoice.id))}
                >
                  {busy === "claim" ? <><Loader2 className="size-4 animate-spin" /> …</> : <>Claim (defaulted)</>}
                </BankButton>
              </div>
            </>
          )}

          {(cs === "released" || cs === "claimed") && terminalTx && (
            <a
              href={EXPLORER + terminalTx}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-bank-blue hover:underline"
            >
              tx {shortHash(terminalTx)} <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      </div>
    </BankCard>
  );
}

interface Props {
  tenantId: string;
  invoiceId?: string;
  go: (r: TenantRoute, opts?: { invoiceId?: string }) => void;
}

export function InvoiceDetail({ tenantId, invoiceId, go }: Props) {
  const { t, lang } = useLang();
  const tenant = getTenant(tenantId)!;
  const { data, loading } = useAsync(() => listInvoices({ creditor: tenant.name }));
  const labels = lang === "es" ? STATUS_LABEL_ES : STATUS_LABEL_EN;

  const fetched = data?.results.find((i) => String(i.id) === invoiceId) ?? null;

  const [offer, setOffer] = useState<UnderwriteResult | null>(null);
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerError, setOfferError] = useState<string | null>(null);
  const [financing, setFinancing] = useState(false);
  const [done, setDone] = useState<FinanceResult | null>(null);
  const [financeError, setFinanceError] = useState<string | null>(null);
  const [conf, setConf] = useState<ConfirmationStatus | null>(null);
  const [confEmails, setConfEmails] = useState<EmailReceipt[] | null>(null);
  const [confBusy, setConfBusy] = useState(false);
  // Local overlay so a buyer's on-chain contract acceptance reflects immediately.
  const [override, setOverride] = useState<ApiInvoice | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const isDraft = fetched?.status === "draft" && !done;

  // Underwrite a draft invoice as soon as it loads.
  useEffect(() => {
    if (!fetched || fetched.status !== "draft") { setOffer(null); return; }
    setOfferLoading(true); setOfferError(null); setOffer(null);
    underwrite(fetched.id)
      .then(setOffer)
      .catch((e) => setOfferError(e instanceof Error ? e.message : "Underwriting failed"))
      .finally(() => setOfferLoading(false));
  }, [fetched]);

  useEffect(() => {
    if (!fetched || fetched.status !== "draft") { setConf(null); setConfEmails(null); return; }
    getConfirmation(fetched.id)
      .then((r) => setConf(r.confirmation))
      .catch(() => setConf(null)); // 404 = no envelope opened yet
  }, [fetched]);

  const confirm = async () => {
    if (!fetched) return;
    setFinancing(true); setFinanceError(null);
    try {
      setDone(await financeInvoice(fetched.id, "USD"));
    } catch (e) {
      setFinanceError(e instanceof Error ? e.message : "Financing failed");
    } finally {
      setFinancing(false);
    }
  };

  const requestConfirmation = async (mode: ConfirmationMode) => {
    if (!fetched) return;
    setConfBusy(true);
    try {
      const r = await openConfirmation(fetched.id, mode);
      setConf(r.confirmation);
      setConfEmails(r.emails);
    } catch (e) {
      setFinanceError(e instanceof Error ? e.message : "Could not open confirmation");
    } finally {
      setConfBusy(false);
    }
  };

  const refreshConfirmation = async () => {
    if (!fetched) return;
    setConfBusy(true); setFinanceError(null);
    try {
      const r = await getConfirmation(fetched.id);
      setConf(r.confirmation);
    } catch (e) {
      setFinanceError(e instanceof Error ? e.message : "Could not refresh confirmation");
    } finally {
      setConfBusy(false);
    }
  };

  const confirmed = conf?.status === "confirmed";

  const acceptContractAction = async (id: number) => {
    setAccepting(true); setAcceptError(null);
    try {
      const res = await acceptContract(id);
      setOverride(res.invoice);
    } catch (e) {
      setAcceptError(e instanceof Error ? e.message : "Contract acceptance failed");
    } finally {
      setAccepting(false);
    }
  };


  const back = (
    <button onClick={() => go("invoices")} className="flex items-center gap-1 text-[13px] font-medium text-bank-muted hover:text-bank-ink">
      <ChevronLeft className="size-4" /> {t.det.back}
    </button>
  );

  // ---- success moment (just financed) ----
  if (done) {
    // Net cash that lands now (advance − origination fee); reserve is face − the
    // gross loan principal, released when the buyer pays — matches the offer card.
    const net = Number(done.net_advance_usd ?? done.principal_usd);
    const holdback = Math.max(0, Number(done.invoice.amount) - Number(done.principal_usd));
    return (
      <div className="mx-auto max-w-lg space-y-4 py-2">
        {back}
        <BankCard className="z-rise overflow-hidden bg-gradient-to-b from-bank-mintbg to-bank-surface p-8 text-center">
          <span className="z-pop mx-auto grid size-16 place-items-center rounded-full bg-bank-mint text-white"><CircleCheck className="size-9" /></span>
          <h1 className="mt-5 font-serif text-[24px] font-medium text-bank-ink">{t.fin.confirmed}</h1>
          <p className="mt-2 text-[14px] text-bank-muted">{t.fin.confirmedSub}</p>
          <div className="z-pop tnum mt-5 font-serif text-[46px] font-medium leading-none text-bank-mint">+{usd(net)}</div>
          <div className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-bank-muted"><Clock className="size-3.5 text-bank-bronze" /> {t.fin.arrivesVal}</div>
          <div className="mt-1 text-[13px] text-bank-muted">{done.invoice.reference} · {done.invoice.debtor_name}</div>
          {holdback > 0 && (
            <div className="mt-4 flex items-center justify-center gap-1.5 rounded-lg bg-bank-surface/70 px-3 py-2 text-[12.5px] text-bank-muted">
              <Lock className="size-3.5" /> {t.fin.confirmedReserve.replace("{amount}", usd(holdback)).replace("{buyer}", done.invoice.debtor_name)}
            </div>
          )}
          {done.loan?.tx_hash && (
            <a href={done.loan.explorer_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] text-bank-blue hover:underline">
              tx {done.loan.tx_hash.slice(0, 10)}… <ExternalLink className="size-3" />
            </a>
          )}
        </BankCard>

        <RailsBlock invoice={done.invoice} />

        <div className="flex gap-3">
          <BankButton variant="secondary" className="flex-1" onClick={() => go("invoices")}>{t.nav.invoices}</BankButton>
          <BankButton className="flex-1" onClick={() => go("home")}>{t.nav.home}</BankButton>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {back}
        <BankCard className="flex items-center justify-center gap-2 px-5 py-14 text-[14px] text-bank-muted"><Loader2 className="size-4 animate-spin" /> {t.states.loading}</BankCard>
      </div>
    );
  }
  if (!fetched) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {back}
        <BankCard className="px-5 py-12 text-center text-[14px] text-bank-muted">{t.states.error}</BankCard>
      </div>
    );
  }

  const invoice = override ?? fetched;
  const face = Number(invoice.amount);
  const rate = (offer?.advance_rate ?? 0) || Number(invoice.advance_rate);
  const advance = Number(invoice.financed_amount ?? Math.round(face * rate));
  const fee = Math.round(face * 0.03);
  const netAmt = advance - fee;
  const holdback = Math.max(0, face - advance);
  const total = face - fee;
  const ds = mapStatus(invoice.status);
  const fundable = offer?.decision === "APPROVE" && offer.fundable;

  // Tier preview: adding the bank's signature unlocks a higher advance.
  const BUYER_ONLY_PENALTY = 0.1; // mirrors backend confirmation.BUYER_ONLY_ADVANCE_PENALTY
  const bankNet = Math.round(face * rate) - fee;
  const onlyNet = Math.round(face * Math.max(0.5, rate - BUYER_ONLY_PENALTY)) - fee;

  const steps: { key: "created" | "financed" | "settled"; done: boolean }[] = [
    { key: "created", done: true },
    { key: "financed", done: ["financed", "settled"].includes(invoice.status) },
    { key: "settled", done: invoice.status === "settled" },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {back}

      {/* header + status timeline */}
      <BankCard className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-bank-line bg-bank-soft px-5 py-4">
          <div>
            <div className="text-[16px] font-semibold text-bank-ink">{invoice.debtor_name}</div>
            <div className="font-mono text-[12px] text-bank-muted">{invoice.reference}</div>
          </div>
          <div className="text-right">
            <div className="tnum text-[18px] font-semibold text-bank-ink">{usd(face)}</div>
            <span className={cn("mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", tone[ds])}>
              <span className="size-1.5 rounded-full bg-current" />{labels[ds]}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 px-5 py-4">
          {steps.map((s, idx) => (
            <div key={s.key} className="flex flex-1 items-center gap-2 last:flex-none">
              <div className={cn("flex items-center gap-2", s.done ? "text-bank-mint" : "text-bank-muted")}>
                <span className={cn("grid size-6 place-items-center rounded-full", s.done ? "bg-bank-mint text-white" : "bg-bank-soft text-bank-muted")}>
                  {s.done ? <Check className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current" />}
                </span>
                <span className="text-[12.5px] font-medium">{t.det.timeline[s.key]}</span>
              </div>
              {idx < steps.length - 1 && <div className={cn("h-px flex-1", steps[idx + 1].done ? "bg-bank-mint" : "bg-bank-line")} />}
            </div>
          ))}
        </div>
      </BankCard>

      {/* draft → live financing offer */}
      {isDraft && (
        offerLoading ? (
          <BankCard className="flex items-center justify-center gap-2 px-5 py-12 text-[14px] text-bank-muted"><Loader2 className="size-4 animate-spin" /> {t.det.underwriting}</BankCard>
        ) : offerError ? (
          <BankCard className="flex flex-col items-center gap-2 px-5 py-10 text-center"><AlertCircle className="size-6 text-bank-danger" /><p className="text-[14px] text-bank-muted">{offerError}</p></BankCard>
        ) : offer ? (
          <>
            <BankCard className="overflow-hidden">
              <div className="space-y-3 px-5 py-5">
                {!fundable && (
                  <div className="mb-1 flex items-start gap-2 rounded-lg bg-bank-amberbg px-3 py-2 text-[13px] text-bank-amber">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{offer.reasons?.[0] ?? "This invoice needs manual review before financing."}</span>
                  </div>
                )}
                <Row label={t.fin.faceValue} value={usd(face)} />

                {/* Now */}
                <div className="pt-1 text-[11.5px] font-semibold uppercase tracking-wide text-bank-muted">{t.fin.nowLabel}</div>
                <Row label={`${t.fin.advanceRate} · ${(rate * 100).toFixed(0)}%`} value={usd(advance)} />
                <Row label={t.fin.fee} value={`−${usd(fee)}`} muted />
                <div className="my-1 border-t border-dashed border-bank-line" />
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-semibold text-bank-ink">{t.fin.youGetNow}</span>
                  <span className="tnum text-[24px] font-semibold text-bank-mint">{usd(netAmt)}</span>
                </div>
                <div className="flex items-center gap-2 text-[13px] text-bank-muted"><Clock className="size-4 text-bank-blue" /> {t.fin.arrives} — <span className="text-bank-ink">{t.fin.arrivesVal}</span></div>

                {/* Later */}
                <div className="mt-2 rounded-lg bg-bank-soft px-3.5 py-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[14px] text-bank-ink2"><Lock className="size-3.5 text-bank-muted" /> {t.fin.reserveReleased}</span>
                    <span className="tnum text-[14.5px] font-medium text-bank-ink">{usd(holdback)}</span>
                  </div>
                  <div className="mt-1 text-[12px] text-bank-muted">{t.fin.reserveSub.replace("{buyer}", invoice.debtor_name)}</div>
                </div>
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[14px] font-medium text-bank-ink">{t.fin.totalReceive}</span>
                  <span className="tnum text-[15px] font-semibold text-bank-ink">{usd(total)}</span>
                </div>
                <p className="text-[12px] leading-relaxed text-bank-muted">{t.fin.reserveExplainer}</p>
                {financeError && <div className="rounded-lg bg-bank-dangerbg px-3 py-2 text-[13px] text-bank-danger">{financeError}</div>}
              </div>
              <div className="flex items-center gap-2 border-t border-bank-line bg-bank-soft px-5 py-3 text-[12.5px] text-bank-muted"><Shield className="size-4 text-bank-mint" /> {t.fin.noFee}</div>
            </BankCard>

            {fundable && !confirmed && (
              <BankCard className="px-5 py-4 space-y-3">
                <div className="text-[14px] font-semibold text-bank-ink">{t.detx.confirmHeading}</div>
                {!conf ? (
                  <>
                    <p className="text-[12.5px] text-bank-muted">
                      {t.detx.confirmBody}
                    </p>
                    <BankButton className="w-full" onClick={() => requestConfirmation("buyer_and_bank")} disabled={confBusy}>
                      {confBusy ? <><Loader2 className="size-4 animate-spin" /> {t.detx.sending}</> : <>{t.detx.buyerAndBank.replace("{amount}", usd(bankNet))}</>}
                    </BankButton>
                    <BankButton variant="secondary" className="w-full" onClick={() => requestConfirmation("buyer_only")} disabled={confBusy}>
                      {t.detx.buyerOnly.replace("{amount}", usd(onlyNet))}
                    </BankButton>
                  </>
                ) : (
                  <div className="space-y-2 text-[13px]">
                    <div className="text-[12.5px] text-bank-muted">
                      {conf.bank_required ? t.detx.buyerAndBankConfirmation : t.detx.buyerOnlyConfirmation}
                    </div>
                    <div className="flex items-center gap-3 text-bank-muted">
                      <span>{t.detx.buyer} {conf.buyer_signed_at ? "✓" : `· ${t.detx.pending}`}</span>
                      {conf.bank_required && <span>{t.detx.bank} {conf.bank_signed_at ? "✓" : `· ${t.detx.pending}`}</span>}
                    </div>
                    {confEmails && (
                      <div className="rounded-lg bg-bank-soft px-3 py-2.5 text-[12.5px]">
                        <div className="font-medium text-bank-ink">{t.detx.signingRequestsSent}</div>
                        <ul className="mt-1 space-y-0.5 text-bank-muted">
                          {confEmails.map((e) => (
                            <li key={e.role} className="flex items-start gap-1.5">
                              <Mail className="mt-0.5 size-3.5 shrink-0 text-bank-mint" />
                              <span>
                                <span className="capitalize text-bank-ink">{e.role}</span> · {e.to_name}{" "}
                                <span className="font-mono text-[11.5px]">&lt;{e.to_email}&gt;</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-1.5 text-[11.5px] text-bank-muted">
                          {t.detx.eachPartySigns}
                        </p>
                      </div>
                    )}
                    <BankButton variant="secondary" className="w-full" onClick={refreshConfirmation} disabled={confBusy}>
                      {confBusy ? <><Loader2 className="size-4 animate-spin" /> {t.detx.refreshing}</> : <>{t.detx.refreshStatus}</>}
                    </BankButton>
                  </div>
                )}
              </BankCard>
            )}

            {fundable && confirmed && (
              <BankButton className="w-full" onClick={confirm} disabled={financing}>
                {financing ? <><Loader2 className="size-4 animate-spin" /> {t.create.creating}</> : <><Check className="size-4" /> {t.fin.confirm}</>}
              </BankButton>
            )}
          </>
        ) : null
      )}

      {/* financed / settled → read-only summary + rails */}
      {!isDraft && invoice.status !== "draft" && (
        <>
          <BankCard className="px-5 py-5">
            <div className="space-y-3">
              <Row label={t.fin.faceValue} value={usd(face)} />
              <Row label={t.det.received} value={usd(netAmt)} />
              <div className="rounded-lg bg-bank-soft px-3.5 py-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[14px] text-bank-ink2">
                    <Lock className="size-3.5 text-bank-muted" /> {invoice.status === "settled" ? t.fin.reserveReleased : t.invoices.reservePending}
                  </span>
                  <span className="tnum text-[14.5px] font-medium text-bank-ink">{usd(holdback)}</span>
                </div>
                {invoice.status === "financed" && <div className="mt-1 text-[12px] text-bank-muted">{t.fin.reserveSub.replace("{buyer}", invoice.debtor_name)}</div>}
              </div>
            </div>
          </BankCard>

          {/* Fractional collateral — tokenize the receivable + pledge to the pool. */}
          <CollateralBlock invoice={invoice} onUpdate={setOverride} />

          {/* On-chain financing contract — the US buyer accepts it on-chain. */}
          {invoice.contract_tx_hash && (
            <BankCard className="px-5 py-4">
              <div className="flex items-start gap-2.5">
                <Shield className="mt-0.5 size-4 shrink-0 text-bank-mint" />
                <div className="flex-1">
                  <div className="text-[13.5px] font-semibold text-bank-ink">{t.detx.financingContract}</div>
                  <div className="mt-0.5 text-[12.5px] text-bank-muted">
                    {invoice.contract_accepted
                      ? t.detx.contractAccepted.replace("{debtor}", invoice.debtor_name)
                      : t.detx.contractOffered.replace("{debtor}", invoice.debtor_name)}
                  </div>
                  {acceptError && <div className="mt-2 rounded-lg bg-bank-dangerbg px-3 py-2 text-[12.5px] text-bank-danger">{acceptError}</div>}
                </div>
                {invoice.contract_accepted ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-bank-mintbg px-2.5 py-1 text-[12px] font-medium text-bank-mint">
                    <Check className="size-3.5" /> {t.detx.accepted}
                  </span>
                ) : (
                  <BankButton onClick={() => acceptContractAction(invoice.id)} disabled={accepting}>
                    {accepting ? <><Loader2 className="size-4 animate-spin" /> …</> : <>{t.detx.buyerAccepts}</>}
                  </BankButton>
                )}
              </div>
            </BankCard>
          )}

          <RailsBlock invoice={invoice} />
        </>
      )}
    </div>
  );
}
