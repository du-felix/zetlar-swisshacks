import { useCallback, useEffect, useState } from "react";
import {
  Banknote, Check, FileText, Landmark, Loader2, Lock, Plug, RefreshCw, ShieldCheck, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BankButton, BankCard, Modal, SectionLabel } from "../components/bank";
import { WalletConnect } from "../components/WalletConnect";
import { useLang } from "../i18n";
import { getTenant } from "../../dashboard/data/mock";
import {
  connectConnection, disconnectConnection, getBankAccounts, getBelvoWidgetToken,
  getConnections, importBelvoInvoices, type BankAccount, type ConnectionCard,
} from "../../dashboard/data/api";

const CATEGORY_ICON = { bank: Landmark, sat: FileText, accounting: Plug } as const;
const MX_BANKS = ["BBVA México", "Santander", "Banorte", "Banamex", "HSBC México"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Connections({ tenantId }: { tenantId: string }) {
  const { t } = useLang();
  const [cards, setCards] = useState<ConnectionCard[]>([]);
  const [belvoLive, setBelvoLive] = useState(false);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<ConnectionCard | null>(null);

  const load = useCallback(async () => {
    const r = await getConnections(tenantId);
    setCards(r.connections);
    setBelvoLive(r.belvo_live);
    const bankOn = r.connections.some((c) => c.category === "bank" && c.status === "connected");
    if (bankOn) {
      try { setAccounts((await getBankAccounts(tenantId)).accounts); } catch { setAccounts([]); }
    } else setAccounts([]);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  const bankOn = cards.some((c) => c.category === "bank" && c.status === "connected");
  const invoiceOn = cards.some((c) => (c.category === "sat" || c.category === "accounting") && c.status === "connected");
  const creditorName = getTenant(tenantId)?.name ?? "";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-[27px] font-medium tracking-tight text-bank-ink">{t.cnx.title}</h1>
        <p className="text-[14px] text-bank-muted">
          {t.cnx.subtitle}
        </p>
      </div>

      {/* the two things that unlock the product */}
      <div className="grid gap-4 sm:grid-cols-2">
        <UnlockTile done={bankOn} icon={Banknote} title={t.cnx.unlockCollectTitle}
          sub={t.cnx.unlockCollectSub} />
        <UnlockTile done={invoiceOn} icon={FileText} title={t.cnx.unlockImportTitle}
          sub={t.cnx.unlockImportSub} />
      </div>

      <div className="space-y-3">
        <SectionLabel>{t.cnx.sources}</SectionLabel>
        {loading ? (
          <BankCard className="flex items-center justify-center gap-2 py-10 text-[14px] text-bank-muted">
            <Loader2 className="size-4 animate-spin" /> {t.cnx.loading}
          </BankCard>
        ) : (
          cards.map((card) => (
            <SourceCard
              key={card.connector_key}
              card={card}
              accounts={card.category === "bank" ? accounts : []}
              onConnect={() => setActive(card)}
              onDisconnect={async () => { await disconnectConnection(tenantId, card.connector_key); load(); }}
              onSync={async () => { await importBelvoInvoices(tenantId, creditorName, card.connector_key); load(); }}
            />
          ))
        )}
      </div>

      <p className="flex items-center gap-1.5 text-[12px] text-bank-muted">
        <ShieldCheck className="size-3.5 text-bank-mint" />
        {belvoLive ? t.cnx.shieldLive : t.cnx.shieldDemo}
      </p>

      <WalletConnect />

      {active && (
        <ConnectModal
          tenantId={tenantId}
          creditorName={creditorName}
          card={active}
          belvoLive={belvoLive}
          onClose={() => setActive(null)}
          onDone={() => { setActive(null); load(); }}
        />
      )}
    </div>
  );
}

function UnlockTile({ done, icon: Icon, title, sub }: { done: boolean; icon: typeof Banknote; title: string; sub: string }) {
  const { t } = useLang();
  return (
    <BankCard className={cn("flex items-start gap-3.5 p-5", done ? "border-bank-mint/40" : "")}>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg",
        done ? "bg-bank-mintbg text-bank-mint" : "bg-bank-soft text-bank-muted")}>
        {done ? <Check className="size-5" /> : <Icon className="size-5" />}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[15px] font-semibold text-bank-ink">{title}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium",
            done ? "bg-bank-mintbg text-bank-mint" : "bg-bank-soft text-bank-muted")}>
            {done ? t.cnx.badgeReady : t.cnx.badgePending}
          </span>
        </div>
        <p className="mt-0.5 text-[12.5px] leading-snug text-bank-muted">{sub}</p>
      </div>
    </BankCard>
  );
}

function SourceCard({
  card, accounts, onConnect, onDisconnect, onSync,
}: {
  card: ConnectionCard;
  accounts: BankAccount[];
  onConnect: () => void;
  onDisconnect: () => void;
  onSync: () => Promise<void>;
}) {
  const { t } = useLang();
  const Icon = CATEGORY_ICON[card.category] ?? Plug;
  const connected = card.status === "connected";
  const isInvoiceSource = card.category === "sat" || card.category === "accounting";
  const importedCount = Number((card.metadata as { total_imported?: number })?.total_imported ?? 0);
  const [syncing, setSyncing] = useState(false);
  return (
    <BankCard className="p-5">
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-bank-navy text-white">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-semibold text-bank-ink">{card.name}</span>
            {connected ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-bank-mintbg px-2 py-0.5 text-[11px] font-medium text-bank-mint">
                <Check className="size-3" /> {t.cnx.statusConnected}
              </span>
            ) : (
              <span className="rounded-full bg-bank-soft px-2 py-0.5 text-[11px] font-medium text-bank-muted">{t.cnx.statusAvailable}</span>
            )}
          </div>
          <p className="mt-0.5 text-[12.5px] leading-snug text-bank-muted">{card.blurb}</p>
          {connected && card.label && (
            <p className="mt-1.5 font-mono text-[11.5px] text-bank-ink2">{card.label}</p>
          )}
        </div>
        <div className="shrink-0">
          {connected ? (
            <BankButton variant="secondary" onClick={onDisconnect} className="px-3.5 py-2 text-[13px]">{t.cnx.btnDisconnect}</BankButton>
          ) : (
            <BankButton onClick={onConnect} className="px-3.5 py-2 text-[13px]">{t.cnx.btnConnect}</BankButton>
          )}
        </div>
      </div>

      {/* bank: show the linked CLABE accounts */}
      {connected && card.category === "bank" && accounts.length > 0 && (
        <div className="mt-4 grid gap-2 border-t border-bank-line pt-4 sm:grid-cols-2">
          {accounts.map((a) => (
            <div key={a.id} className="rounded-lg border border-bank-line bg-bank-soft px-3.5 py-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-bank-ink2">{a.institution}</span>
                <span className="rounded bg-bank-surface px-1.5 py-0.5 font-mono text-[10.5px] text-bank-ink2">{a.currency}</span>
              </div>
              <div className="mt-1 font-mono text-[12.5px] tracking-wide text-bank-ink">{a.identifier_kind} {a.clabe}</div>
            </div>
          ))}
        </div>
      )}

      {/* invoice sources: imported count + re-sync */}
      {connected && isInvoiceSource && (
        <div className="mt-4 flex items-center justify-between border-t border-bank-line pt-4">
          <span className="text-[12.5px] text-bank-muted">
            {importedCount > 0 ? t.cnx.importedCount.replace("{count}", String(importedCount)) : t.cnx.importReady}
          </span>
          <button
            onClick={async () => { setSyncing(true); try { await onSync(); } finally { setSyncing(false); } }}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-md border border-bank-line bg-bank-surface px-3 py-1.5 text-[12.5px] font-medium text-bank-ink transition-colors hover:bg-bank-soft disabled:opacity-50"
          >
            {syncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} {t.cnx.btnSync}
          </button>
        </div>
      )}
    </BankCard>
  );
}

/** Connect flow: real Belvo widget when live, a believable mock otherwise. */
function ConnectModal({
  tenantId, creditorName, card, belvoLive, onClose, onDone,
}: {
  tenantId: string;
  creditorName: string;
  card: ConnectionCard;
  belvoLive: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useLang();
  const isInvoiceSource = card.category === "sat" || card.category === "accounting";
  const [phase, setPhase] = useState<"form" | "working" | "live">("form");
  const [step, setStep] = useState("");
  const [bank, setBank] = useState(MX_BANKS[0]);
  const [clabe, setClabe] = useState("");
  const [rfc, setRfc] = useState("");
  const [ciec, setCiec] = useState("");
  const [provider, setProvider] = useState("Facturama");

  // Live mode: hand off to the Belvo Connect Widget (consent inside Belvo's iframe).
  useEffect(() => {
    if (!belvoLive) return;
    setPhase("live");
    (async () => {
      try {
        const tok = await getBelvoWidgetToken(card.category);
        if (tok.mode !== "live" || !tok.access) { setPhase("form"); return; }
        await loadBelvoScript();
        const sdk = (window as { belvoSDK?: { createWidget(token: string, opts: unknown): { build(): void } } }).belvoSDK;
        sdk?.createWidget(tok.access, {
          locale: "es",
          callback: async (linkId: string, institution: string) => {
            await connectConnection(tenantId, card.connector_key, { link_id: linkId, label: institution });
            if (isInvoiceSource) { try { await importBelvoInvoices(tenantId, creditorName, card.connector_key); } catch { /* non-fatal */ } }
            onDone();
          },
          onExit: () => onClose(),
        }).build();
      } catch { setPhase("form"); }
    })();
  }, [belvoLive, card, tenantId, onClose, onDone]);

  async function runMock() {
    setPhase("working");
    let label: string;
    if (card.category === "bank") {
      setStep(t.cnx.stepBankConnecting); await sleep(900);
      setStep(t.cnx.stepBankVerifying); await sleep(1000);
      label = `${bank} · CLABE …${(clabe || "012180001509876543").slice(-4)}`;
    } else if (card.category === "sat") {
      setStep(t.cnx.stepSatAuthorizing); await sleep(900);
      setStep(t.cnx.stepSatImporting); await sleep(1100);
      label = `SAT · RFC ${(rfc || "EKU9003173C9").toUpperCase()}`;
    } else {
      setStep(t.cnx.stepProviderConnecting.replace("{provider}", provider)); await sleep(900);
      label = provider;
    }
    await connectConnection(tenantId, card.connector_key, { label });
    if (isInvoiceSource) {
      setStep(t.cnx.stepSyncing); await sleep(600);
      try { await importBelvoInvoices(tenantId, creditorName, card.connector_key); } catch { /* non-fatal */ }
    }
    onDone();
  }

  return (
    <Modal onClose={onClose}>
      <div className="w-full max-w-md rounded-xl border border-bank-line bg-bank-surface p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-serif text-[19px] font-medium text-bank-ink">{t.cnx.modalTitle.replace("{name}", card.name)}</h2>
            <p className="mt-0.5 text-[12.5px] text-bank-muted">{card.blurb}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-bank-muted hover:bg-bank-soft hover:text-bank-ink"><X className="size-4" /></button>
        </div>

        {phase === "live" && (
          <div id="belvo" className="mt-5 grid min-h-[120px] place-items-center text-[13px] text-bank-muted">
            <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> {t.cnx.openingBelvo}</span>
          </div>
        )}

        {phase === "working" && (
          <div className="mt-6 grid place-items-center gap-3 py-6 text-center">
            <Loader2 className="size-6 animate-spin text-bank-navy" />
            <div className="text-[13.5px] text-bank-ink">{step}</div>
          </div>
        )}

        {phase === "form" && (
          <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); runMock(); }}>
            {card.category === "bank" && (
              <>
                <Field label={t.cnx.labelBank}>
                  <select value={bank} onChange={(e) => setBank(e.target.value)} className={INPUT}>
                    {MX_BANKS.map((b) => <option key={b}>{b}</option>)}
                  </select>
                </Field>
                <Field label={t.cnx.labelClabe}>
                  <input value={clabe} onChange={(e) => setClabe(e.target.value.replace(/\D/g, "").slice(0, 18))}
                    inputMode="numeric" placeholder="0121 8000 1509 8765 43" className={cn(INPUT, "font-mono tracking-wide")} />
                </Field>
              </>
            )}
            {card.category === "sat" && (
              <>
                <Field label={t.cnx.labelRfc}><input value={rfc} onChange={(e) => setRfc(e.target.value.toUpperCase())} placeholder="EKU9003173C9" className={cn(INPUT, "font-mono")} /></Field>
                <Field label={t.cnx.labelCiec}><input type="password" value={ciec} onChange={(e) => setCiec(e.target.value)} placeholder="••••••••" className={INPUT} /></Field>
                <p className="flex items-center gap-1.5 text-[11.5px] text-bank-muted"><Lock className="size-3" /> {t.cnx.ciecNotice}</p>
              </>
            )}
            {card.category === "accounting" && (
              <Field label={t.cnx.labelProvider}>
                <select value={provider} onChange={(e) => setProvider(e.target.value)} className={INPUT}>
                  {["Facturama", "CONTPAQi", "Alegra", "Aspel", "Bind ERP"].map((p) => <option key={p}>{p}</option>)}
                </select>
              </Field>
            )}
            <BankButton type="submit" className="mt-1 w-full">{t.cnx.btnConnect}</BankButton>
          </form>
        )}
      </div>
    </Modal>
  );
}

const INPUT = "w-full rounded-md border border-bank-line bg-bank-surface px-3 py-2 text-[14px] text-bank-ink outline-none transition-colors focus:border-bank-navy";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] font-medium text-bank-ink">{label}</span>
      {children}
    </label>
  );
}

function loadBelvoScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as { belvoSDK?: unknown }).belvoSDK) return resolve();
    const s = document.createElement("script");
    s.src = "https://cdn.belvo.io/belvo-widget-1-stable.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("belvo widget failed to load"));
    document.body.appendChild(s);
  });
}
