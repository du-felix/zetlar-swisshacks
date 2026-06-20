// Mock auth + multi-tenant session. No real secrets, no localStorage — session lives
// in React state and persists across in-app navigation only (cleared on logout/reload).

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export type Role = "super" | "tenant";

export interface Session {
  role: Role;
  userName: string;
  tenantId?: string; // set when role === "tenant"
}

interface AuthValue {
  session: Session | null;
  /** Super-admin can impersonate a tenant ("view as"). */
  viewAsTenantId: string | null;
  login: (session: Session) => void;
  logout: () => void;
  viewAs: (tenantId: string) => void;
  exitViewAs: () => void;
  /** What the UI should actually render. */
  effectiveView: "login" | "admin" | "tenant";
  /** The tenant whose data is shown (own tenant, or the impersonated one). */
  effectiveTenantId: string | null;
  impersonating: boolean;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [viewAsTenantId, setViewAsTenantId] = useState<string | null>(null);

  const value = useMemo<AuthValue>(() => {
    const impersonating = session?.role === "super" && viewAsTenantId != null;
    let effectiveView: AuthValue["effectiveView"] = "login";
    let effectiveTenantId: string | null = null;
    if (session) {
      if (session.role === "tenant") {
        effectiveView = "tenant";
        effectiveTenantId = session.tenantId ?? null;
      } else if (impersonating) {
        effectiveView = "tenant";
        effectiveTenantId = viewAsTenantId;
      } else {
        effectiveView = "admin";
      }
    }
    return {
      session,
      viewAsTenantId,
      login: (s) => { setSession(s); setViewAsTenantId(null); },
      logout: () => { setSession(null); setViewAsTenantId(null); },
      viewAs: (id) => setViewAsTenantId(id),
      exitViewAs: () => setViewAsTenantId(null),
      effectiveView,
      effectiveTenantId,
      impersonating: !!impersonating,
    };
  }, [session, viewAsTenantId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used within AuthProvider");
  return v;
}
