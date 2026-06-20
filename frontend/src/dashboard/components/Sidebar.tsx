import { Bot, Building2, Landmark, Layers, LayoutDashboard, LogOut, Plug, ShieldAlert, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { Wordmark } from "./Brand";
import type { RouteName } from "../routes";

const NAV: { key: RouteName; label: string; icon: typeof LayoutDashboard; hint: string }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard, hint: "Money cockpit" },
  { key: "pipeline", label: "Pipeline", icon: Workflow, hint: "Deal flow" },
  { key: "tenants", label: "Tenants", icon: Building2, hint: "Exporter accounts" },
  { key: "risk", label: "Risk & Portfolio", icon: ShieldAlert, hint: "Concentration" },
  { key: "capital", label: "Capital & Vault", icon: Landmark, hint: "Lending track" },
  { key: "yield", label: "Zetlar Yield", icon: Layers, hint: "Structured product" },
  { key: "integrations", label: "Integrations", icon: Plug, hint: "Connected apps" },
  { key: "agent", label: "Agent", icon: Bot, hint: "Autonomous underwriter" },
];

export function Sidebar({
  active,
  onSelect,
  onLogout,
}: {
  active: RouteName;
  onSelect: (k: RouteName) => void;
  onLogout: () => void;
}) {
  return (
    <aside className="hidden w-[248px] shrink-0 flex-col border-r border-z-line/60 bg-z-surface/70 px-4 py-6 lg:flex">
      <div className="px-2">
        <Wordmark />
      </div>
      <div className="mt-1.5 px-2 font-mono text-[10px] uppercase tracking-[0.22em] text-z-muted">
        operator cockpit
      </div>

      <nav className="mt-8 flex flex-1 flex-col gap-1.5">
        {NAV.map((item) => {
          const isActive =
            active === item.key ||
            (active === "invoice" && item.key === "pipeline") ||
            ((active === "tenant" || active === "buyer") && item.key === "tenants");
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              onClick={() => onSelect(item.key)}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                isActive ? "bg-z-mint/10 text-z-ink" : "text-z-muted hover:bg-black/[0.04] hover:text-z-ink",
              )}
            >
              {isActive && (
                <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-z-mint" />
              )}
              <Icon className={cn("size-[18px]", isActive ? "text-z-mint" : "")} strokeWidth={2} />
              <div className="flex-1">
                <div className="text-[13.5px] font-medium">{item.label}</div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="rounded-xl border border-z-line/60 bg-z-panel/50 p-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-z-mint to-z-blue text-xs font-semibold text-white">
            MR
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-z-ink">M. Rivera</div>
            <div className="truncate text-[11px] text-z-muted">zetlar · super-admin</div>
          </div>
          <button onClick={onLogout} className="grid size-7 place-items-center rounded-lg text-z-muted transition-colors hover:bg-black/[0.045] hover:text-z-coral" aria-label="Log out">
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
