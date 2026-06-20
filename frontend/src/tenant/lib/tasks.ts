import { useEffect, useState } from "react";
import {
  getBalance, getConnections, listInvoices, listKycDocuments,
} from "../../dashboard/data/api";
import { usd } from "../../dashboard/lib/format";
import type { TenantRoute } from "../TenantApp";

export type TaskKind = "connect" | "kyc" | "finance" | "withdraw" | "due";

export interface TenantTask {
  id: string;
  kind: TaskKind;
  title: string;
  sub: string;
  route: TenantRoute;
}

const KYC_REQUIRED = 5;

function daysUntil(iso?: string | null): number {
  if (!iso) return 9999;
  const d = new Date(iso + (iso.length <= 10 ? "T00:00:00" : ""));
  return Math.ceil((d.getTime() - Date.now()) / 86_400_000);
}

/**
 * Derives the exporter's pending actions from live state — the "action center".
 * Nothing is stored: each task is computed from connections, KYC, invoices and
 * balance, so it always reflects reality and clears itself when resolved.
 */
export function useTenantTasks(tenantId: string, tenantName: string) {
  const [tasks, setTasks] = useState<TenantTask[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [conns, kyc, inv, bal] = await Promise.all([
          getConnections(tenantId).catch(() => null),
          listKycDocuments(tenantName).catch(() => []),
          listInvoices({ creditor: tenantName }).catch(() => ({ results: [] } as { results: never[] })),
          getBalance(tenantName).catch(() => null),
        ]);
        const out: TenantTask[] = [];

        const satOn = conns?.connections.some(
          (c) => (c.category === "sat" || c.category === "accounting") && c.status === "connected",
        );
        if (!satOn) {
          out.push({ id: "connect", kind: "connect", title: "Conecta el SAT", sub: "Importa tus facturas (CFDIs) automáticamente", route: "connections" });
        }

        const kycTypes = new Set((kyc || []).map((d) => d.doc_type));
        if (kycTypes.size < KYC_REQUIRED) {
          out.push({ id: "kyc", kind: "kyc", title: "Completa tu verificación", sub: `${kycTypes.size}/${KYC_REQUIRED} documentos · necesaria para financiar`, route: "verification" });
        }

        const mine = (inv as { results?: { id: number; status: string; reference: string; debtor_name: string; due_date: string | null }[] }).results ?? [];
        const eligible = mine.filter((i) => i.status === "draft");
        if (eligible.length) {
          const s = eligible.length > 1;
          out.push({ id: "finance", kind: "finance", title: `${eligible.length} factura${s ? "s" : ""} lista${s ? "s" : ""} para anticipo`, sub: "Solicita tu pago anticipado", route: "invoices" });
        }

        const avail = bal ? Number(bal.available) : 0;
        if (avail > 0) {
          out.push({ id: "withdraw", kind: "withdraw", title: `${usd(avail)} listos para transferir`, sub: "Envíalos a tu cuenta bancaria (SPEI)", route: "home" });
        }

        mine
          .filter((i) => i.status === "financed" && daysUntil(i.due_date) >= 0 && daysUntil(i.due_date) <= 7)
          .slice(0, 2)
          .forEach((i) => out.push({ id: "due-" + i.id, kind: "due", title: `Factura ${i.reference} vence pronto`, sub: `${i.debtor_name} · ${i.due_date}`, route: "invoices" }));

        if (alive) setTasks(out);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [tenantId, tenantName]);

  return { tasks, loading };
}
