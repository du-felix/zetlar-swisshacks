// Lightweight client-side session for the onboarding flow.
// Persists the signed-up exporter's id in localStorage so a returning user
// skips the wizard and lands straight on the dashboard.
//
//   const id = getSessionExporterId();   // null until they finish signup
//   if (id === null) <show OnboardingWizard />
//
// This is demo-grade auth (no token); the backend is the source of truth for
// the Exporter record — we only cache which exporter "this browser" is.

const KEY = "float.exporterId";

/** The exporter id this browser is signed in as, or null if none. */
export function getSessionExporterId(): number | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const id = Number(raw);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    // localStorage can throw in private mode / sandboxed iframes.
    return null;
  }
}

/** Remember the exporter for next time (call after signup completes). */
export function setSessionExporterId(id: number): void {
  try {
    localStorage.setItem(KEY, String(id));
  } catch {
    // best-effort — a failed write just means they re-onboard next visit.
  }
}

/** Forget the current exporter (sign out / reset onboarding). */
export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
