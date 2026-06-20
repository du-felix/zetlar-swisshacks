import { useEffect } from "react";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { Login } from "./auth/Login";
import { AdminApp } from "./dashboard/AdminApp";
import { TenantApp } from "./tenant/TenantApp";

function Router() {
  const { effectiveView, effectiveTenantId, impersonating, exitViewAs, logout } = useAuth();

  // Keep the document background in sync with the active theme (dark cockpit / light bank).
  useEffect(() => {
    document.body.style.backgroundColor = effectiveView === "tenant" ? "#f5f8fc" : "#070f1e";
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
  return (
    <AuthProvider>
      <Router />
    </AuthProvider>
  );
}
