import { useEffect } from "react";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { Login } from "./auth/Login";
import { AdminApp } from "./dashboard/AdminApp";
import { TenantApp } from "./tenant/TenantApp";
import { Toaster } from "./components/ui/sonner";
import { ConfirmPortal } from "./confirm/ConfirmPortal";

function Router() {
  const { effectiveView, effectiveTenantId, impersonating, exitViewAs, logout } = useAuth();

  // Keep the document background in sync with the active theme. Both surfaces are
  // light now — the cockpit is a light operator console, the tenant a calm bank.
  useEffect(() => {
    document.body.style.backgroundColor = effectiveView === "tenant" ? "#f5f8fc" : "#eef2f8";
  }, [effectiveView]);

  if (effectiveView === "login") return <Login />;
  if (effectiveView === "tenant" && effectiveTenantId) {
    return (
      <TenantApp
        tenantId={effectiveTenantId}
        impersonating={impersonating}
        onExitImpersonation={exitViewAs}
        onLogout={logout}
      />
    );
  }
  return <AdminApp />;
}

export default function App() {
  const path = window.location.pathname;
  if (path.startsWith("/confirm/")) {
    const token = path.replace(/^\/confirm\//, "").replace(/\/$/, "");
    return <ConfirmPortal token={token} />;
  }

  return (
    <AuthProvider>
      <Router />
      <Toaster position="bottom-right" richColors closeButton />
    </AuthProvider>
  );
}
