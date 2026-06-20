import { Check, Plug, Sparkles } from "lucide-react";
import { BankButton, BankCard } from "../components/bank";
import { getIntegrations, getTenant } from "../../dashboard/data/mock";
import { useLang } from "../i18n";

export function Connections({ tenantId }: { tenantId: string }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const apps = getIntegrations().filter((i) => i.tenantConnectable);
  const connected = (id: string) => tenant.connectedApps.includes(id);
  const accounting = apps.filter((a) => a.category === "Accounting & e-invoicing");
  const hasAccounting = accounting.some((a) => connected(a.id));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-bank-ink">{t.conn.title}</h1>
        <p className="text-[14px] text-bank-muted">{t.conn.sub}</p>
      </div>

      {!hasAccounting && (
        <BankCard className="flex items-center gap-4 border-bank-mint/30 bg-bank-mintbg p-5">
          <span className="grid size-10 place-items-center rounded-xl bg-bank-navy text-white"><Sparkles className="size-5" /></span>
          <div className="flex-1">
            <div className="text-[14.5px] font-semibold text-bank-ink">{t.conn.onboard}</div>
            <div className="text-[13px] text-bank-muted">{t.conn.sub}</div>
          </div>
        </BankCard>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {apps.map((a) => {
          const isConn = connected(a.id);
          return (
            <BankCard key={a.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-bank-soft text-bank-ink2">
                  <Plug className="size-5" />
                </span>
                {isConn ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-bank-mintbg px-2.5 py-1 text-[12px] font-medium text-bank-mint">
                    <Check className="size-3.5" /> {t.conn.connected}
                  </span>
                ) : (
                  <span className="rounded-full bg-bank-soft px-2.5 py-1 text-[12px] font-medium text-bank-muted">{t.conn.available}</span>
                )}
              </div>
              <div className="mt-3 text-[15px] font-semibold text-bank-ink">{a.name}</div>
              <p className="mt-1 flex-1 text-[13px] leading-relaxed text-bank-muted">{a.blurb}</p>
              <div className="mt-4">
                <BankButton variant={isConn ? "secondary" : "primary"} className="w-full">
                  {isConn ? t.conn.configure : t.conn.connect}
                </BankButton>
              </div>
            </BankCard>
          );
        })}
      </div>
      <p className="text-[12px] text-bank-muted">Connections are mocked for this demo · clearly labelled sandbox vs live in the operator console.</p>
    </div>
  );
}
