import { Banknote, Plug, RefreshCw, ShieldCheck, Umbrella } from "lucide-react";
import { toast } from "sonner";
import { Eyebrow, Panel, Pill } from "../components/primitives";
import { getIntegrations } from "../data/mock";
import type { ConnStatus, Integration } from "../data/types";
import { dateShort } from "../lib/format";

const statusTone: Record<ConnStatus, "mint" | "blue" | "muted"> = {
  connected: "mint",
  sandbox: "blue",
  available: "muted",
};

const categoryIcon = {
  "Rails & banking": Banknote,
  Verification: ShieldCheck,
  "Accounting & e-invoicing": Plug,
  Insurance: Umbrella,
} as const;

function Card({ it }: { it: Integration }) {
  const action = it.status === "connected" ? "Configure" : it.status === "sandbox" ? "Go live" : "Connect";

  function handleAction() {
    if (it.status === "connected") {
      // Genuinely wired connectors: an honest acknowledgement, no fake config flow.
      toast(`${it.name} is live`, {
        description: "This connector is wired behind the feature-flagged interface. Configuration is managed by your zetlar contact.",
      });
      return;
    }
    // Sandbox / available connectors are gated — be honest, don't fake a connection.
    toast("Connector access is gated", {
      description: `${it.name} is illustrative on this view — request access via your zetlar contact to enable it.`,
    });
  }

  return (
    <Panel className="flex flex-col">
      <div className="flex items-start justify-between">
        <span className="grid size-10 place-items-center rounded-xl bg-black/[0.035] text-z-ink ring-1 ring-inset ring-z-line/60">
          <Plug className="size-5" />
        </span>
        <Pill tone={statusTone[it.status]} dot={it.status === "connected"}>{it.status}</Pill>
      </div>
      <div className="mt-3 text-[15px] font-semibold text-z-ink">{it.name}</div>
      <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-z-muted">{it.blurb}</p>
      <div className="mt-3 flex items-center justify-between border-t border-z-line/50 pt-3">
        <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-z-muted">
          <RefreshCw className="size-3" /> {it.lastSync ? `synced ${dateShort(it.lastSync)}` : "not connected"}
        </span>
        <button onClick={handleAction} className="text-[12px] font-medium text-z-mint transition-opacity hover:opacity-80">{action} →</button>
      </div>
    </Panel>
  );
}

export function Integrations() {
  const all = getIntegrations();
  const categories = ["Rails & banking", "Verification", "Accounting & e-invoicing", "Insurance"] as const;

  return (
    <div className="space-y-6">
      <Panel className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Eyebrow>Connector registry</Eyebrow>
          <p className="mt-1.5 max-w-xl text-[13px] text-z-muted">
            The connected ecosystem. New integrations are <span className="text-z-ink">config, not code</span> — each connector
            implements one interface. Sandbox vs live is labelled per connector.
          </p>
        </div>
        <div className="flex gap-2">
          <Pill tone="mint" dot>{all.filter((i) => i.status === "connected").length} live</Pill>
          <Pill tone="blue">{all.filter((i) => i.status === "sandbox").length} sandbox</Pill>
        </div>
      </Panel>

      {categories.map((cat) => {
        const items = all.filter((i) => i.category === cat);
        const Icon = categoryIcon[cat];
        return (
          <div key={cat}>
            <div className="mb-3 flex items-center gap-2">
              <Icon className="size-4 text-z-muted" />
              <h3 className="text-[14px] font-semibold text-z-ink">{cat}</h3>
              <span className="font-mono text-[11px] text-z-muted">{items.length}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((it) => <Card key={it.id} it={it} />)}
            </div>
          </div>
        );
      })}

      <p className="px-1 font-mono text-[10.5px] text-z-muted">
        Representative integration registry · connectors shown are illustrative. Live partners are wired behind a
        feature-flagged interface; sandbox/available connectors are gated — access is provisioned per tenant.
      </p>
    </div>
  );
}
