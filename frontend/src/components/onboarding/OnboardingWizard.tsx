// Exporter onboarding wizard — signup → KYC (real on-chain credential) → bank → done.
//
// App mounts this for brand-new exporters (no session yet) and swaps to the
// dashboard once it completes:
//
//   import { getSessionExporterId, setSessionExporterId } from "@/lib/session";
//   import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";
//
//   const [exporterId, setExporterId] = useState(getSessionExporterId());
//   ...
//   {exporterId === null ? (
//     <OnboardingWizard onComplete={(e) => { setSessionExporterId(e.id); setExporterId(e.id); /* show dashboard */ }} />
//   ) : (
//     <Dashboard exporterId={exporterId} />
//   )}

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Building2,
  CheckCircle2,
  Landmark,
  Loader2,
  PartyPopper,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { api, type Exporter } from "@/lib/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KycChecklist } from "@/components/onboarding/KycChecklist";
import { Stepper } from "@/components/onboarding/Stepper";

const STEPS = ["Sign up", "Verify", "Bank", "Done"] as const;

// RFC (Registro Federal de Contribuyentes): 12 chars for companies, 13 for
// individuals. Loose check — server is the real validator.
const isValidRfc = (rfc: string) => /^[A-ZÑ&0-9]{12,13}$/i.test(rfc.trim());
const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
// CLABE is always exactly 18 digits.
const isValidClabe = (clabe: string) => /^\d{18}$/.test(clabe.replace(/\s/g, ""));

export function OnboardingWizard({
  onComplete,
}: {
  onComplete: (exporter: Exporter) => void;
}) {
  const [step, setStep] = useState(0);
  const [exporter, setExporter] = useState<Exporter | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1 — signup fields
  const [name, setName] = useState("");
  const [rfc, setRfc] = useState("");
  const [email, setEmail] = useState("");

  // Step 2 — KYC
  const [kycRunning, setKycRunning] = useState(false);
  const kycDone = exporter?.kyc_status === "verified";

  // Step 3 — bank
  const [clabe, setClabe] = useState("");

  function fail(title: string, e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    setError(msg);
    toast.error(title, { description: msg });
  }

  // --- Step 1: Sign up -------------------------------------------------------
  async function submitSignup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Enter your company name.");
    if (!isValidRfc(rfc)) return setError("RFC should be 12–13 characters (your Mexican tax ID).");
    if (!isValidEmail(email)) return setError("Enter a valid email address.");
    setBusy(true);
    try {
      const created = await api.signup({
        name: name.trim(),
        rfc: rfc.trim().toUpperCase(),
        email: email.trim(),
      });
      setExporter(created);
      toast.success("Account created", { description: "A custodial XRPL wallet is ready." });
      setStep(1);
    } catch (err) {
      fail("Could not create your account", err);
    } finally {
      setBusy(false);
    }
  }

  // --- Step 2: KYC -----------------------------------------------------------
  async function runKyc() {
    if (!exporter) return;
    setError(null);
    setKycRunning(true);
    try {
      const updated = await api.runKyc(exporter.id);
      setExporter(updated);
      toast.success("KYC verified", { description: "On-chain credential issued to your wallet." });
    } catch (err) {
      fail("Verification failed", err);
    } finally {
      setKycRunning(false);
    }
  }

  // --- Step 3: Connect bank --------------------------------------------------
  async function submitBank(e: React.FormEvent) {
    e.preventDefault();
    if (!exporter) return;
    setError(null);
    if (!isValidClabe(clabe)) return setError("A CLABE is exactly 18 digits.");
    setBusy(true);
    try {
      const updated = await api.connectBank(exporter.id, clabe.replace(/\s/g, ""));
      setExporter(updated);
      toast.success("Payout bank connected", { description: "Your pesos will land here via SPEI." });
      setStep(3);
    } catch (err) {
      fail("Could not connect your bank", err);
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setError(null);
    setStep((s) => Math.max(0, s - 1));
  }

  return (
    <div className="min-h-svh bg-background">
      {/* Brand header — mirrors the dashboard chrome */}
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Banknote className="size-4" />
            </div>
            <span className="font-semibold tracking-tight">Float</span>
            <span className="hidden text-sm text-muted-foreground sm:inline">
              · Mexico → US trade finance
            </span>
          </div>
          <Badge variant="outline" className="gap-1.5 font-normal text-muted-foreground">
            <span className="inline-block size-1.5 rounded-full bg-success" />
            XRPL · Devnet
          </Badge>
        </div>
      </header>

      <main className="mx-auto flex max-w-lg flex-col gap-6 px-4 py-10 sm:py-16">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-muted text-2xl">
            🥑
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Get set up to get paid</h1>
          <p className="text-balance text-muted-foreground">
            Turn your US-buyer invoices into cash in minutes — onboard once, finance forever.
          </p>
        </div>

        <Card>
          <CardContent className="flex flex-col gap-6 py-6">
            <Stepper steps={[...STEPS]} current={step} />

            {error && (
              <Alert variant="destructive">
                <AlertTitle>Something needs fixing</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* ---------------- Step 1 · Sign up ---------------- */}
            {step === 0 && (
              <form onSubmit={submitSignup} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="company">Company name</Label>
                  <Input
                    id="company"
                    placeholder="Aguacates de Michoacán SA"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="rfc">RFC (Mexican tax ID)</Label>
                  <Input
                    id="rfc"
                    placeholder="AME180521XY3"
                    value={rfc}
                    maxLength={13}
                    autoCapitalize="characters"
                    className="uppercase"
                    onChange={(e) => setRfc(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    We validate this against SAT — it proves your business is real.
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email">Work email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="finanzas@aguacates.mx"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <Button type="submit" size="lg" disabled={busy} className="mt-1">
                  {busy ? (
                    <Loader2 data-icon="inline-start" className="animate-spin" />
                  ) : (
                    <ArrowRight data-icon="inline-end" />
                  )}
                  {busy ? "Creating account…" : "Create account"}
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  We spin up a custodial XRPL wallet for you behind the scenes.
                </p>
              </form>
            )}

            {/* ---------------- Step 2 · KYC ---------------- */}
            {step === 1 && (
              <div className="flex flex-col gap-5">
                <div className="flex items-start gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Building2 className="size-5" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h2 className="font-medium">Verify your business</h2>
                    <p className="text-sm text-muted-foreground">
                      One-time KYB/KYC. On approval we issue a reusable on-chain KYC credential to
                      your wallet.
                    </p>
                  </div>
                </div>

                {kycRunning || kycDone ? (
                  <KycChecklist running={kycRunning} done={kycDone} />
                ) : (
                  <div className="rounded-lg border border-dashed bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">
                    We'll check SAT, beneficial owners and sanctions lists, then mint your
                    credential.
                  </div>
                )}

                {kycDone && exporter && (
                  <div className="flex flex-col gap-3 rounded-lg border border-success/30 bg-success/5 p-4">
                    <div className="flex items-center gap-2 font-medium text-success">
                      <CheckCircle2 className="size-5" />
                      KYC verified ✓
                    </div>
                    <p className="text-sm text-muted-foreground">
                      A verifiable XLS-70 credential now lives on your XRPL wallet — no need to
                      re-verify for the next financier.
                    </p>
                    {exporter.credential_explorer_url && (
                      <a
                        href={exporter.credential_explorer_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex w-fit items-center gap-1 font-mono text-xs text-primary hover:underline"
                      >
                        View on XRPL
                        <ArrowUpRight className="size-3" />
                      </a>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <Button variant="ghost" size="lg" onClick={back} disabled={kycRunning}>
                    <ArrowLeft data-icon="inline-start" />
                    Back
                  </Button>
                  {kycDone ? (
                    <Button size="lg" onClick={() => setStep(2)}>
                      Continue
                      <ArrowRight data-icon="inline-end" />
                    </Button>
                  ) : (
                    <Button size="lg" onClick={runKyc} disabled={kycRunning}>
                      {kycRunning ? (
                        <Loader2 data-icon="inline-start" className="animate-spin" />
                      ) : (
                        <ShieldCheck data-icon="inline-start" />
                      )}
                      {kycRunning ? "Verifying…" : "Run verification"}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* ---------------- Step 3 · Connect bank ---------------- */}
            {step === 2 && (
              <form onSubmit={submitBank} className="flex flex-col gap-5">
                <div className="flex items-start gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Landmark className="size-5" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h2 className="font-medium">Connect your payout bank</h2>
                    <p className="text-sm text-muted-foreground">
                      This is where your pesos land via SPEI when an advance settles.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="clabe">CLABE (18 digits)</Label>
                  <Input
                    id="clabe"
                    inputMode="numeric"
                    placeholder="012180001234567895"
                    value={clabe}
                    maxLength={18}
                    className="font-mono tracking-wide"
                    onChange={(e) => setClabe(e.target.value.replace(/[^\d]/g, ""))}
                    autoFocus
                  />
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {clabe.length}/18 digits
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Button type="button" variant="ghost" size="lg" onClick={back} disabled={busy}>
                    <ArrowLeft data-icon="inline-start" />
                    Back
                  </Button>
                  <Button type="submit" size="lg" disabled={busy}>
                    {busy ? (
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                    ) : (
                      <ArrowRight data-icon="inline-end" />
                    )}
                    {busy ? "Connecting…" : "Connect bank"}
                  </Button>
                </div>
              </form>
            )}

            {/* ---------------- Step 4 · Done ---------------- */}
            {step === 3 && exporter && (
              <div className="flex flex-col items-center gap-5 py-2 text-center">
                <div className="flex size-14 items-center justify-center rounded-2xl bg-success/10 text-success">
                  <PartyPopper className="size-7" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <h2 className="text-xl font-semibold tracking-tight">
                    You're set, {exporter.name} 🥑
                  </h2>
                  <p className="text-balance text-muted-foreground">
                    Submit your first invoice to get paid today.
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2 rounded-lg border bg-muted/30 p-4 text-left text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">KYC</span>
                    <Badge variant="success" className="gap-1">
                      <ShieldCheck className="size-3" />
                      Verified
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Payout bank</span>
                    <span className="font-mono text-xs">
                      CLABE ••••{(exporter.bank_clabe ?? clabe).slice(-4)}
                    </span>
                  </div>
                  {exporter.wallet_address && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">XRPL wallet</span>
                      <span className="font-mono text-xs">
                        {exporter.wallet_address.slice(0, 6)}…{exporter.wallet_address.slice(-4)}
                      </span>
                    </div>
                  )}
                </div>

                <Button size="lg" className="w-full" onClick={() => onComplete(exporter)}>
                  Go to dashboard
                  <ArrowRight data-icon="inline-end" />
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <p className="flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          Bank-grade KYC · reusable on-chain credential · funds settled on the XRP Ledger
        </p>
      </main>
    </div>
  );
}
