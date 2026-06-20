import { useState } from "react";
import { Building2, Landmark, LayoutDashboard, Plug, ShieldAlert, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "../auth/AuthContext";
import { RailsProvider } from "./lib/rails";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { Overview } from "./screens/Overview";
import { Pipeline } from "./screens/Pipeline";
import { InvoiceDetail } from "./screens/InvoiceDetail";
import { RiskPortfolio } from "./screens/RiskPortfolio";
import { CapitalVault } from "./screens/CapitalVault";
import { Tenants } from "./screens/Tenants";
import { Integrations } from "./screens/Integrations";
import { ROUTE_META, type Route, type RouteName } from "./routes";

const MOBILE_NAV: { key: RouteName; label: string; icon: typeof LayoutDashboard }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "pipeline", label: "Pipeline", icon: Workflow },
  { key: "tenants", label: "Tenants", icon: Building2 },
  { key: "risk", label: "Risk", icon: ShieldAlert },
  { key: "capital", label: "Capital", icon: Landmark },
  { key: "integrations", label: "Apps", icon: Plug },
];

export function AdminApp() {
  const { logout, viewAs } = useAuth();
  const [route, setRoute] = useState<Route>({ name: "overview" });
  const go = (name: RouteName) => setRoute({ name });
  const openInvoice = (invoiceId: string) => setRoute({ name: "invoice", invoiceId });
  const meta = ROUTE_META[route.name];

  return (
    <RailsProvider>
      <div className="z-grid pointer-events-none fixed inset-0 -z-10 opacity-[0.35]" />
      <div className="flex min-h-screen bg-z-base text-z-ink">
        <Sidebar active={route.name} onSelect={go} onLogout={logout} />

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar title={meta.title} sub={meta.sub} />

          <nav className="flex gap-1 overflow-x-auto border-b border-z-line/60 bg-z-surface/70 px-3 py-2 lg:hidden">
            {MOBILE_NAV.map((item) => {
              const isActive = route.name === item.key || (route.name === "invoice" && item.key === "pipeline");
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => go(item.key)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                    isActive ? "bg-z-panel text-z-mint z-ring" : "text-z-muted",
                  )}
                >
                  <Icon className="size-3.5" /> {item.label}
                </button>
              );
            })}
          </nav>

          <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-7">
            <div key={route.name + (route.invoiceId ?? "")} className="z-rise">
              {route.name === "overview" && <Overview />}
              {route.name === "pipeline" && <Pipeline onOpen={openInvoice} />}
              {route.name === "tenants" && <Tenants onViewAs={viewAs} />}
              {route.name === "risk" && <RiskPortfolio />}
              {route.name === "capital" && <CapitalVault />}
              {route.name === "integrations" && <Integrations />}
              {route.name === "invoice" && route.invoiceId && (
                <InvoiceDetail invoiceId={route.invoiceId} onBack={() => go("pipeline")} />
              )}
            </div>
          </main>

          <footer className="mx-auto w-full max-w-[1320px] px-4 py-5 sm:px-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-z-line/50 pt-4 font-mono text-[10.5px] text-z-muted">
              <span>zetlar operator cockpit · MX → US receivables ledger</span>
              <span>Mock data · settlement on RLUSD + MXNB (XRPL) · IBAN via AMINA — integration points labelled</span>
            </div>
          </footer>
        </div>
      </div>
    </RailsProvider>
  );
}
