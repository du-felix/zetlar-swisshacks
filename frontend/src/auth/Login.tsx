import { useState } from "react";
import { ArrowRight, Building2, ShieldCheck } from "lucide-react";
import { Wordmark } from "../dashboard/components/Brand";
import { TENANTS } from "../dashboard/data/mock";
import { useAuth } from "./AuthContext";

export function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <div className="onyx-canvas relative min-h-screen overflow-hidden text-z-ink">
      <div className="z-grid pointer-events-none absolute inset-0 opacity-30" />
      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-10 lg:grid-cols-2">
        {/* left — pitch */}
        <div className="hidden lg:block">
          <Wordmark />
          <h1 className="mt-10 max-w-md font-serif text-[38px] font-medium leading-[1.08] tracking-tight text-z-ink">
            The receivables ledger for the{" "}
            <span className="text-z-bronze">Mexico → US</span> corridor.
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-z-muted">
            Buyer-anchored reverse factoring. CFDI/SAT + RUG verified. Advanced in minutes,
            settled on RLUSD + MXNB — the crypto rail stays invisible to the exporter.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            {["SAT-verified", "Buyer-confirmed", "Insured", "Settled on XRPL"].map((t) => (
              <span key={t} className="rounded-full border border-z-line/60 bg-z-panel/50 px-3 py-1.5 text-[12px] text-z-muted">
                {t}
              </span>
            ))}
          </div>
        </div>

        {/* right — login card */}
        <div className="mx-auto w-full max-w-md">
          <div className="z-card rounded-3xl p-7">
            <div className="lg:hidden">
              <Wordmark />
              <div className="mt-6" />
            </div>
            <h2 className="font-serif text-[22px] font-medium text-z-ink">Sign in</h2>
            <p className="mt-1 text-[13px] text-z-muted">Operator & tenant access</p>

            <form
              className="mt-6 space-y-3.5"
              onSubmit={(e) => { e.preventDefault(); login({ role: "super", userName: "M. Rivera" }); }}
            >
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-z-ink">Work email</span>
                <input
                  type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.mx" autoComplete="email"
                  className="w-full rounded-xl border border-z-line/70 bg-white/60 px-3.5 py-2.5 text-[14px] text-z-ink placeholder:text-z-muted/70 outline-none transition-colors focus:border-z-bronze/70"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-z-ink">Password</span>
                <input
                  type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••" autoComplete="current-password"
                  className="w-full rounded-xl border border-z-line/70 bg-white/60 px-3.5 py-2.5 text-[14px] text-z-ink placeholder:text-z-muted/70 outline-none transition-colors focus:border-z-bronze/70"
                />
              </label>
              <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-md bg-z-navy py-2.5 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-[#0f1a45]">
                Sign in <ArrowRight className="size-4" />
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-[11px] text-z-muted">
              <span className="h-px flex-1 bg-z-line/60" /> demo · jump to a role <span className="h-px flex-1 bg-z-line/60" />
            </div>

            <button
              onClick={() => login({ role: "super", userName: "M. Rivera" })}
              className="flex w-full items-center gap-3 rounded-xl border border-z-line/70 bg-z-panel/40 px-4 py-3 text-left transition-colors hover:border-z-mint/40 hover:bg-z-panel/70"
            >
              <span className="grid size-9 place-items-center rounded-lg bg-z-mint/12 text-z-mint ring-1 ring-inset ring-z-mint/30">
                <ShieldCheck className="size-4.5" />
              </span>
              <div className="flex-1">
                <div className="text-[13.5px] font-medium text-z-ink">zetlar · super-admin</div>
                <div className="text-[11.5px] text-z-muted">Internal operator cockpit — all tenants</div>
              </div>
              <ArrowRight className="size-4 text-z-muted" />
            </button>

            <div className="mt-2 space-y-2">
              <div className="px-1 text-[11px] text-z-muted">Tenant (exporter) accounts</div>
              {TENANTS.slice(0, 2).map((t) => (
                <button
                  key={t.id}
                  onClick={() => login({ role: "tenant", userName: "Treasury", tenantId: t.id })}
                  className="flex w-full items-center gap-3 rounded-xl border border-z-line/60 bg-z-panel/30 px-4 py-2.5 text-left transition-colors hover:border-z-blue/40 hover:bg-z-panel/60"
                >
                  <span className="grid size-9 place-items-center rounded-lg bg-z-blue/12 text-z-blue ring-1 ring-inset ring-z-blue/30">
                    <Building2 className="size-4.5" />
                  </span>
                  <div className="flex-1">
                    <div className="text-[13.5px] font-medium text-z-ink">{t.name}</div>
                    <div className="text-[11.5px] text-z-muted">{t.city} · exporter dashboard</div>
                  </div>
                  <ArrowRight className="size-4 text-z-muted" />
                </button>
              ))}
            </div>
          </div>
          <p className="mt-4 text-center text-[11px] text-z-muted">
            Mock authentication · no real credentials. Choose any role to explore.
          </p>
        </div>
      </div>
    </div>
  );
}
