import { useState } from "react";
import { CreditCard, FileText, Home as HomeIcon, LogOut, Plug, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { BoltMark, Wordmark } from "../dashboard/components/Brand";
import { getTenant } from "../dashboard/data/mock";
import { LangProvider, useLang } from "./i18n";
import { Home } from "./screens/Home";
import { Invoices } from "./screens/Invoices";
import { InvoiceDetail } from "./screens/InvoiceDetail";
import { Payments } from "./screens/Payments";
import { Connections } from "./screens/Connections";
import { Verification } from "./screens/Verification";

export type TenantRoute = "home" | "invoices" | "invoiceDetail" | "payments" | "connections" | "verification";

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
    { key: "verification", label: "Verificación", icon: ShieldCheck },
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

      <div className="flex">
        {/* icon rail — navy, private-bank, pinned to the left edge */}
        <aside className="sticky top-0 hidden h-screen w-[68px] shrink-0 flex-col items-center border-r border-bank-line bg-bank-navy py-5 md:flex">
          <BoltMark variant="blue" className="size-9" />
          <nav className="mt-8 flex flex-1 flex-col items-center gap-1.5">
            {NAV.map((n) => {
              const active = route === n.key;
              const Icon = n.icon;
              return (
                <button
                  key={n.key}
                  onClick={() => go(n.key)}
                  aria-label={n.label}
                  className={cn(
                    "group relative grid size-11 place-items-center rounded-lg transition-colors",
                    active ? "bg-white/[0.1] text-white" : "text-white/55 hover:bg-white/[0.06] hover:text-white",
                  )}
                >
                  {active && <span className="absolute left-0 top-1/2 h-5 w-[2.5px] -translate-y-1/2 rounded-r-full bg-bank-bronze" />}
                  <Icon className="size-[19px]" strokeWidth={1.8} />
                  <span className="pointer-events-none absolute left-[118%] z-30 whitespace-nowrap rounded-md bg-bank-navy px-2 py-1 text-[12px] font-medium text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity group-hover:opacity-100">
                    {n.label}
                  </span>
                </button>
              );
            })}
          </nav>
          <button onClick={onLogout} aria-label={t.common.logout} className="group relative grid size-11 place-items-center rounded-lg text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white">
            <LogOut className="size-[19px]" />
            <span className="pointer-events-none absolute left-[118%] z-30 whitespace-nowrap rounded-md bg-bank-navy px-2 py-1 text-[12px] font-medium text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity group-hover:opacity-100">
              {t.common.logout}
            </span>
          </button>
        </aside>

        {/* main */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-bank-line bg-bank-bg/85 px-6 py-3.5 backdrop-blur">
            <div className="flex items-center md:hidden">
              <Wordmark className="text-[19px]" />
            </div>
            <div className="hidden min-w-0 flex-1 md:block">
              <div className="truncate font-serif text-[17px] font-medium text-bank-ink">{tenant.name}</div>
              <div className="text-[12px] text-bank-muted">{t.status[tenant.status]} · {tenant.city} · RFC {tenant.rfc}</div>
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
          <nav className="flex gap-1 overflow-x-auto border-b border-white/60 bg-white/55 px-3 py-2 backdrop-blur-xl md:hidden">
            {NAV.map((n) => {
              const active = route === n.key;
              return (
                <button key={n.key} onClick={() => go(n.key)} className={cn("shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium", active ? "bg-z-onyx text-white" : "text-bank-muted")}>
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
              {route === "verification" && <Verification tenantId={tenantId} />}
            </div>

            <footer className="mx-auto mt-8 max-w-[920px] border-t border-bank-line px-4 pb-8 pt-4 text-[11px] leading-relaxed text-bank-muted sm:px-6">
              <span className="font-medium text-bank-ink2">zetlar</span> · Financiamiento de facturas para exportadores ·
              CFDI/SAT verificado · liquidación por SPEI (MXN) y RLUSD (USD) ·
              Tus datos se transmiten cifrados. Demo sobre XRPL Devnet.
            </footer>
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
