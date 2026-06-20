import { useState } from "react";
import { CreditCard, FileText, Home as HomeIcon, LogOut, Plug } from "lucide-react";
import { cn } from "@/lib/utils";
import { BoltMark } from "../dashboard/components/Brand";
import { getTenant } from "../dashboard/data/mock";
import { LangProvider, useLang } from "./i18n";
import { Home } from "./screens/Home";
import { Invoices } from "./screens/Invoices";
import { InvoiceDetail } from "./screens/InvoiceDetail";
import { Payments } from "./screens/Payments";
import { Connections } from "./screens/Connections";

export type TenantRoute = "home" | "invoices" | "invoiceDetail" | "payments" | "connections";

interface Props {
  tenantId: string;
  impersonating?: boolean;
  onExitImpersonation?: () => void;
  onLogout: () => void;
}

function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <div className="flex items-center rounded-lg border border-bank-line bg-bank-surface p-0.5 text-[12px] font-semibold">
      {(["es", "en"] as const).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          className={cn("rounded-md px-2 py-1 uppercase transition-colors", lang === l ? "bg-bank-ink text-white" : "text-bank-muted hover:text-bank-ink")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Shell({ tenantId, impersonating, onExitImpersonation, onLogout }: Props) {
  const { t } = useLang();
  const [route, setRoute] = useState<TenantRoute>("home");
  const [detailId, setDetailId] = useState<string | undefined>();
  const tenant = getTenant(tenantId)!;

  const go = (r: TenantRoute, opts?: { invoiceId?: string }) => {
    if (opts?.invoiceId) setDetailId(opts.invoiceId);
    setRoute(r);
  };

  // Invoice detail is reached from Home / the invoice list, not the main nav.
  const NAV: { key: TenantRoute; label: string; icon: typeof HomeIcon }[] = [
    { key: "home", label: t.nav.home, icon: HomeIcon },
    { key: "invoices", label: t.nav.invoices, icon: FileText },
    { key: "payments", label: t.nav.payments, icon: CreditCard },
    { key: "connections", label: t.nav.connections, icon: Plug },
  ];

  return (
    <div className="bank min-h-screen bg-bank-bg">
      {impersonating && (
        <div className="flex items-center justify-center gap-3 bg-bank-ink px-4 py-2 text-[12.5px] text-white">
          <span>Viewing as <span className="font-semibold">{tenant.name}</span> (impersonation)</span>
          <button onClick={onExitImpersonation} className="rounded-md bg-white/15 px-2.5 py-1 font-medium hover:bg-white/25">
            Exit to admin
          </button>
        </div>
      )}

      <div className="mx-auto flex max-w-[1200px]">
        {/* sidebar */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-bank-line bg-bank-surface px-3.5 py-5 md:flex">
          <div className="flex items-center gap-2.5 px-2">
            <BoltMark className="size-7 rounded-[7px]" />
            <span className="flex items-baseline gap-1 text-[18px] font-semibold tracking-tight text-bank-ink">
              <span className="font-bold text-bank-mint">{"{"}</span>zetlar<span className="font-bold text-bank-mint">{"}"}</span>
            </span>
          </div>
          <nav className="mt-7 flex flex-1 flex-col gap-1">
            {NAV.map((n) => {
              const active = route === n.key;
              const Icon = n.icon;
              return (
                <button
                  key={n.key}
                  onClick={() => go(n.key)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors",
                    active ? "bg-bank-mintbg text-bank-mint" : "text-bank-ink2 hover:bg-bank-soft",
                  )}
                >
                  <Icon className="size-[18px]" /> {n.label}
                </button>
              );
            })}
          </nav>
          <button onClick={onLogout} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium text-bank-muted transition-colors hover:bg-bank-soft hover:text-bank-danger">
            <LogOut className="size-[18px]" /> {t.common.logout}
          </button>
        </aside>

        {/* main */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-bank-line bg-bank-surface/90 px-5 py-3 backdrop-blur">
            <div className="flex items-center gap-2.5 md:hidden">
              <BoltMark className="size-6 rounded-md" />
              <span className="flex items-baseline gap-0.5 font-semibold text-bank-ink">
                <span className="font-bold text-bank-mint">{"{"}</span>zetlar<span className="font-bold text-bank-mint">{"}"}</span>
              </span>
            </div>
            <div className="hidden min-w-0 flex-1 md:block">
              <div className="truncate text-[14px] font-semibold text-bank-ink">{tenant.name}</div>
              <div className="text-[12px] text-bank-muted">{t.status[tenant.status]} · {tenant.city}</div>
            </div>
            <div className="flex flex-1 items-center justify-end gap-2">
              <LangToggle />
              <span className="grid size-9 place-items-center rounded-full bg-bank-soft text-[12px] font-semibold text-bank-ink2">
                {tenant.name.slice(0, 2).toUpperCase()}
              </span>
              <button onClick={onLogout} className="grid size-9 place-items-center rounded-full text-bank-muted transition-colors hover:bg-bank-soft hover:text-bank-danger md:hidden" aria-label={t.common.logout}>
                <LogOut className="size-4" />
              </button>
            </div>
          </header>

          {/* mobile nav */}
          <nav className="flex gap-1 overflow-x-auto border-b border-bank-line bg-bank-surface px-3 py-2 md:hidden">
            {NAV.map((n) => {
              const active = route === n.key;
              return (
                <button key={n.key} onClick={() => go(n.key)} className={cn("shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium", active ? "bg-bank-mintbg text-bank-mint" : "text-bank-muted")}>
                  {n.label}
                </button>
              );
            })}
          </nav>

          <main className="mx-auto max-w-[920px] px-4 py-6 sm:px-6">
            <div key={route} className="z-rise">
              {route === "home" && <Home tenantId={tenantId} go={go} />}
              {route === "invoices" && <Invoices tenantId={tenantId} go={go} />}
              {route === "invoiceDetail" && <InvoiceDetail tenantId={tenantId} invoiceId={detailId} go={go} />}
              {route === "payments" && <Payments tenantId={tenantId} />}
              {route === "connections" && <Connections tenantId={tenantId} />}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}

export function TenantApp(props: Props) {
  return (
    <LangProvider>
      <Shell {...props} />
    </LangProvider>
  );
}
