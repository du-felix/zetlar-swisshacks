import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Loader2, QrCode, ShieldCheck, Wallet } from "lucide-react";
import { BankButton, BankCard, SectionLabel } from "./bank";
import { useLang } from "../i18n";
import {
  getWalletConnectStatus, startWalletConnect,
  type WalletConnectStart, type WalletConnectStatus,
} from "../../dashboard/data/api";

type Phase = "idle" | "connecting" | "connected" | "error";

/**
 * Non-custodial wallet sign-in (Xaman / XUMM): the exporter proves they control
 * their XRPL payout address. Address proof only — no value transaction is ever
 * signed here; financing stays on the custodial backend. Shows a real Xaman QR
 * when the API keys are configured, a labelled demo handshake otherwise.
 */
export function WalletConnect() {
  const { t } = useLang();
  const [phase, setPhase] = useState<Phase>("idle");
  const [start, setStart] = useState<WalletConnectStart | null>(null);
  const [status, setStatus] = useState<WalletConnectStatus | null>(null);
  const [err, setErr] = useState("");
  const pollRef = useRef<number | null>(null);

  const stopPoll = useCallback(() => {
    if (pollRef.current !== null) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  const begin = useCallback(async () => {
    setErr(""); setStatus(null);
    try {
      const s = await startWalletConnect();
      setStart(s); setPhase("connecting");
    } catch (e) {
      setErr(String(e)); setPhase("error");
    }
  }, []);

  // Poll the sign-in while the exporter approves in their wallet.
  useEffect(() => {
    if (phase !== "connecting" || !start) return;
    let alive = true;
    const tick = async () => {
      try {
        const st = await getWalletConnectStatus(start.uuid);
        if (!alive) return;
        if (st.cancelled || st.expired) { stopPoll(); setErr(t.wallet.cancelled); setPhase("error"); return; }
        if (st.signed && st.account) { stopPoll(); setStatus(st); setPhase("connected"); }
      } catch { /* transient — keep polling */ }
    };
    pollRef.current = window.setInterval(tick, 1500);
    tick();
    return () => { alive = false; stopPoll(); };
  }, [phase, start, stopPoll, t.wallet.cancelled]);

  useEffect(() => () => stopPoll(), [stopPoll]);

  const reset = () => { stopPoll(); setPhase("idle"); setStart(null); setStatus(null); setErr(""); };

  return (
    <div className="space-y-3">
      <SectionLabel>{t.wallet.title}</SectionLabel>
      <BankCard className="p-5">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-bank-navy text-white">
            <Wallet className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-semibold text-bank-ink">{t.wallet.title}</span>
              {phase === "connected" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-bank-mintbg px-2 py-0.5 text-[11px] font-medium text-bank-mint">
                  <Check className="size-3" /> {t.wallet.connected}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[12.5px] leading-snug text-bank-muted">{t.wallet.subtitle}</p>
          </div>
          <div className="shrink-0">
            {phase === "idle" && (
              <BankButton onClick={begin} className="px-3.5 py-2 text-[13px]">{t.wallet.connect}</BankButton>
            )}
            {phase === "connected" && (
              <BankButton variant="secondary" onClick={reset} className="px-3.5 py-2 text-[13px]">{t.wallet.disconnect}</BankButton>
            )}
          </div>
        </div>

        {/* connecting: QR + deeplink + waiting */}
        {phase === "connecting" && start && (
          <div className="mt-4 grid gap-4 border-t border-bank-line pt-4 sm:grid-cols-[auto_1fr] sm:items-center">
            <div className="grid size-36 place-items-center overflow-hidden rounded-lg border border-bank-line bg-white">
              {start.qr_png ? (
                <img src={start.qr_png} alt="Xaman sign-in QR" className="size-full object-contain" />
              ) : (
                <QrCode className="size-16 text-bank-ink2/30" strokeWidth={1} />
              )}
            </div>
            <div className="space-y-2.5">
              <div className="text-[14px] font-semibold text-bank-ink">{t.wallet.scanTitle}</div>
              <p className="text-[12.5px] leading-snug text-bank-muted">{t.wallet.scanSub}</p>
              {start.deeplink && (
                <a href={start.deeplink} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md border border-bank-line bg-bank-surface px-3 py-1.5 text-[12.5px] font-medium text-bank-ink transition-colors hover:bg-bank-soft">
                  <ExternalLink className="size-3.5" /> {t.wallet.openApp}
                </a>
              )}
              <div className="flex items-center gap-2 pt-0.5 text-[12px] text-bank-muted">
                <Loader2 className="size-3.5 animate-spin" /> {t.wallet.waiting}
              </div>
              {!start.live && (
                <p className="text-[11.5px] text-bank-muted">{t.wallet.demoNote}</p>
              )}
            </div>
          </div>
        )}

        {/* connected: proven address + live balance + explorer */}
        {phase === "connected" && status?.account && (
          <div className="mt-4 space-y-3 border-t border-bank-line pt-4">
            <p className="flex items-center gap-1.5 text-[12px] text-bank-mint">
              <ShieldCheck className="size-3.5" /> {t.wallet.proven}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bank-line bg-bank-soft px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="font-mono text-[12.5px] tracking-wide text-bank-ink break-all">{status.account}</div>
                {status.funded && status.balance_xrp && (
                  <div className="mt-0.5 text-[12px] text-bank-muted">{t.wallet.balance}: {status.balance_xrp} XRP</div>
                )}
              </div>
              {status.explorer_url && (
                <a href={status.explorer_url} target="_blank" rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-medium text-bank-navy hover:underline">
                  <ExternalLink className="size-3.5" /> {t.wallet.viewExplorer}
                </a>
              )}
            </div>
          </div>
        )}

        {/* error / cancelled */}
        {phase === "error" && (
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-bank-line pt-4">
            <span className="text-[12.5px] text-bank-muted">{err || t.wallet.cancelled}</span>
            <BankButton variant="secondary" onClick={begin} className="px-3.5 py-2 text-[13px]">{t.wallet.retry}</BankButton>
          </div>
        )}

        {phase === "idle" && (
          <p className="mt-3 border-t border-bank-line pt-3 text-[12.5px] text-bank-muted">{t.wallet.blurb}</p>
        )}
      </BankCard>
    </div>
  );
}
