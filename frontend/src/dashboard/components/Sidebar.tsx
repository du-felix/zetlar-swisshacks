import { Bot, Building2, Landmark, Layers, LayoutDashboard, LogOut, MailCheck, Plug, RefreshCw, ShieldAlert, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { BoltMark, Wordmark } from "./Brand";
import type { RouteName } from "../routes";

const NAV: { key: RouteName; label: string; icon: typeof LayoutDashboard; hint: string }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard, hint: "Money cockpit" },
  { key: "pipeline", label: "Pipeline", icon: Workflow, hint: "Deal flow" },
  { key: "tenants", label: "Tenants", icon: Building2, hint: "Exporter accounts" },
  { key: "confirmations", label: "Confirmations", icon: MailCheck, hint: "Signing outbox" },
  { key: "risk", label: "Risk & Portfolio", icon: ShieldAlert, hint: "Concentration" },
  { key: "capital", label: "Capital & Vault", icon: Landmark, hint: "Lending track" },
  { key: "flywheel", label: "Capital Flywheel", icon: RefreshCw, hint: "The money cycle" },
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
    <aside className="group/sb sticky top-0 z-40 hidden h-screen w-[68px] shrink-0 lg:block">
      <div className="absolute inset-y-0 left-0 flex w-[68px] flex-col overflow-hidden border-r border-white/5 bg-z-navy py-6 text-white transition-[width] duration-200 ease-out group-hover/sb:w-[238px] group-hover/sb:shadow-2xl">
        {/* one logo per state: { Z } mark collapsed, { zetlar } wordmark expanded */}
        <div className="flex items-center pl-[18px] pr-3">
          <BoltMark variant="blue" className="size-8 shrink-0 group-hover/sb:hidden" />
          <Wordmark tone="light" className="hidden whitespace-nowrap text-[20px] group-hover/sb:inline-flex" />
        </div>

        <nav className="mt-8 flex flex-1 flex-col gap-1 px-3">
          {NAV.map((item) => {
            const isActive =
              active === item.key ||
              (active === "invoice" && item.key === "pipeline");
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                onClick={() => onSelect(item.key)}
                aria-label={item.label}
                title={item.label}
                className={cn(
                  "relative flex items-center gap-3 rounded-lg py-2.5 pl-[11px] pr-3 text-left transition-colors",
                  isActive
                    ? "bg-white/[0.1] text-white"
                    : "text-white/55 hover:bg-white/[0.06] hover:text-white",
                )}
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 h-5 w-[2.5px] -translate-y-1/2 rounded-r-full bg-z-bronze" />
                )}
                <Icon
                  className={cn("size-[19px] shrink-0", isActive ? "text-z-bronze" : "text-current")}
                  strokeWidth={1.8}
                />
                <span className="whitespace-nowrap text-[13.5px] font-medium opacity-0 transition-opacity duration-150 group-hover/sb:opacity-100">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="mx-3 flex items-center gap-2.5 rounded-lg bg-white/[0.05] p-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-z-bronze text-xs font-semibold text-white">
            MR
          </span>
          <div className="min-w-0 flex-1 opacity-0 transition-opacity duration-150 group-hover/sb:opacity-100">
            <div className="truncate text-[13px] font-medium text-white">M. Rivera</div>
            <div className="truncate text-[11px] text-white/45">Portfolio Manager</div>
          </div>
          <button onClick={onLogout} className="grid size-7 shrink-0 place-items-center rounded-lg text-white/45 opacity-0 transition-colors hover:bg-white/10 hover:text-white group-hover/sb:opacity-100" aria-label="Log out">
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
