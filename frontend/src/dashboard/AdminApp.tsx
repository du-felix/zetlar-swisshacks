import { useRef, useState } from "react";
import { Bot, Building2, Landmark, Layers, LayoutDashboard, MailCheck, Plug, RefreshCw, ShieldAlert, Workflow } from "lucide-react";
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
import { CapitalFlywheel } from "./screens/CapitalFlywheel";
import { Yield } from "./screens/Yield";
import { Tenants } from "./screens/Tenants";
import { Confirmations } from "./screens/Confirmations";
import { TenantDetail } from "./screens/TenantDetail";
import { BuyerDetail } from "./screens/BuyerDetail";
import { Integrations } from "./screens/Integrations";
import { Agent } from "./screens/Agent";
import { ROUTE_META, type Route, type RouteName } from "./routes";

const MOBILE_NAV: { key: RouteName; label: string; icon: typeof LayoutDashboard }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "pipeline", label: "Pipeline", icon: Workflow },
  { key: "tenants", label: "Tenants", icon: Building2 },
  { key: "confirmations", label: "Confirm", icon: MailCheck },
  { key: "risk", label: "Risk", icon: ShieldAlert },
  { key: "capital", label: "Capital", icon: Landmark },
  { key: "flywheel", label: "Cycle", icon: RefreshCw },
  { key: "yield", label: "Yield", icon: Layers },
  { key: "integrations", label: "Apps", icon: Plug },
  { key: "agent", label: "Agent", icon: Bot },
];

export function AdminApp() {
  const { logout, viewAs } = useAuth();
  const [route, setRoute] = useState<Route>({ name: "overview" });
  const history = useRef<Route[]>([]);
  // navigate pushes the current route so detail pages get a natural "back".
  const navigate = (next: Route) => {
    history.current.push(route);
    setRoute(next);
  };
  const back = () => setRoute(history.current.pop() ?? { name: "overview" });
  // Top-level nav (sidebar/tabs) resets the back stack.
  const go = (name: RouteName) => {
    history.current = [];
    setRoute({ name });
  };
  const meta = ROUTE_META[route.name];

  return (
    <RailsProvider>
      <div className="onyx-canvas flex min-h-screen text-z-ink">
        <Sidebar active={route.name} onSelect={go} onLogout={logout} />

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar title={meta.title} sub={meta.sub} />

          <nav className="flex gap-1 overflow-x-auto border-b border-z-line/70 bg-white/60 px-3 py-2 backdrop-blur-xl lg:hidden">
            {MOBILE_NAV.map((item) => {
              const isActive =
                route.name === item.key ||
                (route.name === "invoice" && item.key === "pipeline") ||
                ((route.name === "tenant" || route.name === "buyer") && item.key === "tenants");
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => go(item.key)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                    isActive ? "bg-z-onyx text-white" : "text-z-muted",
                  )}
                >
                  <Icon className="size-3.5" /> {item.label}
                </button>
              );
            })}
          </nav>

          <main className="w-full flex-1 px-5 py-6 sm:px-8 2xl:px-10">
            <div key={route.name + (route.invoice?.id ?? route.tenantName ?? route.buyerName ?? "")} className="z-rise">
              {route.name === "overview" && <Overview />}
              {route.name === "pipeline" && <Pipeline onOpen={(inv) => navigate({ name: "invoice", invoice: inv })} />}
              {route.name === "invoice" && route.invoice && (
                <InvoiceDetail invoice={route.invoice} onBack={back} />
              )}
              {route.name === "tenants" && (
                <Tenants
                  onViewAs={viewAs}
                  onOpen={(name) => navigate({ name: "tenant", tenantName: name })}
                />
              )}
              {route.name === "confirmations" && <Confirmations />}
              {route.name === "tenant" && route.tenantName && (
                <TenantDetail
                  name={route.tenantName}
                  onBack={back}
                  onOpenBuyer={(buyer) => navigate({ name: "buyer", buyerName: buyer })}
                  onViewAs={viewAs}
                />
              )}
              {route.name === "buyer" && route.buyerName && (
                <BuyerDetail
                  name={route.buyerName}
                  onBack={back}
                  onOpenTenant={(tenant) => navigate({ name: "tenant", tenantName: tenant })}
                />
              )}
              {route.name === "risk" && <RiskPortfolio />}
              {route.name === "capital" && <CapitalVault />}
              {route.name === "flywheel" && <CapitalFlywheel />}
              {route.name === "yield" && <Yield />}
              {route.name === "integrations" && <Integrations />}
              {route.name === "agent" && <Agent />}
            </div>
          </main>

          <footer className="w-full px-5 py-5 sm:px-8 2xl:px-10">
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
