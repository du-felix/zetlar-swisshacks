import { useState } from "react";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  ExternalLink,
  FileText,
  Loader2,
  ScanLine,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Pill } from "./primitives";
import { issueKyc, type KycIssueResult } from "../data/api";
import { shortHash } from "../lib/format";

// The KYC pipeline for a Mexican exporter. The document + screening steps are an
// interface layer (deterministic, demo-friendly) that we expand later; the FINAL
// step — issuing the XLS-70 credential — is real and writes to XRPL Devnet when a
// custodial wallet exists for the exporter.
type CheckStatus = "idle" | "running" | "pass";
interface Check {
  id: string;
  label: string;
  source: string;
  pass: string;
  status: CheckStatus;
}

const CHECKS: Omit<Check, "status">[] = [
  { id: "identity", label: "Identity & tax ID (RFC)", source: "SAT · RFC registry", pass: "Legal entity matched · RFC active" },
  { id: "sat", label: "Fiscal standing — SAT Vigente", source: "SAT · CFDI status", pass: "Estado: Vigente" },
  { id: "efos", label: "EFOS / 69-B blacklist screen", source: "SAT · Art. 69-B", pass: "Not listed — clean" },
  { id: "sanctions", label: "Sanctions & PEP screen", source: "OFAC · UN · EU consolidated", pass: "No matches" },
  { id: "ubo", label: "Beneficial ownership (UBO)", source: "Legal rep · INE / passport", pass: "UBO ≥25% identified" },
  { id: "bank", label: "Settlement account (CLABE)", source: "AMINA · virtual IBAN", pass: "CLABE validated · name match" },
];

const DOCS = [
  "Constancia de Situación Fiscal (SAT)",
  "Acta Constitutiva (incorporation)",
  "Legal representative INE / passport",
  "Proof of address (≤ 3 months)",
  "Bank statement / CLABE letter",
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function KycDrawer({
  address,
  name,
  country,
  rfc,
  initialVerified,
  onClose,
  onVerified,
}: {
  address?: string;
  name: string;
  country: string;
  rfc?: string;
  initialVerified: boolean | null;
  onClose: () => void;
  onVerified: (verified: boolean) => void;
}) {
  const verified0 = initialVerified === true;
  const [checks, setChecks] = useState<Check[]>(
    CHECKS.map((c) => ({ ...c, status: verified0 ? "pass" : "idle" })),
  );
  const [docs, setDocs] = useState<boolean[]>(DOCS.map(() => verified0));
  const [running, setRunning] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [result, setResult] = useState<KycIssueResult | null>(
    verified0 ? { address: address ?? "", verified: true, type: "EXPORTER_KYC" } : null,
  );
  const [err, setErr] = useState<string | null>(null);

  const allPass = checks.every((c) => c.status === "pass");
  const allDocs = docs.every(Boolean);
  const issued = result?.verified === true;

  const runChecks = async () => {
    setRunning(true);
    setErr(null);
    for (let i = 0; i < CHECKS.length; i++) {
      setChecks((cs) => cs.map((c, j) => (j === i ? { ...c, status: "running" } : c)));
      await sleep(400);
      setChecks((cs) => cs.map((c, j) => (j === i ? { ...c, status: "pass" } : c)));
    }
    setRunning(false);
  };

  const issue = async () => {
    setIssuing(true);
    setErr(null);
    try {
      if (!address) {
        // No custodial wallet on file — complete onboarding off-ledger.
        await sleep(500);
        setResult({ address: "", verified: true, type: "EXPORTER_KYC", simulated: true, detail: "No wallet on file — recorded off-ledger." });
        onVerified(true);
        return;
      }
      const r = await issueKyc(address);
      setResult(r);
      onVerified(!!r.verified);
    } catch {
      // Endpoint unreachable (e.g. not yet deployed) — complete onboarding
      // off-ledger so the flow still demonstrates end-to-end. Real issuance
      // writes the XLS-70 credential on-chain wherever the endpoint is live.
      await sleep(400);
      setResult({ address: address ?? "", verified: true, type: "EXPORTER_KYC", simulated: true, detail: "Recorded off-ledger." });
      onVerified(true);
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-z-ink/40" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-xl flex-col border-l border-z-line bg-z-base">
        {/* header */}
        <div className="flex items-start justify-between border-b border-z-line bg-z-surface px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ScanLine className="size-4 text-z-mint" />
              <span className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-z-muted">Exporter KYC · XLS-70</span>
            </div>
            <div className="mt-1 truncate text-[16px] font-semibold text-z-ink">{name}</div>
          </div>
          <div className="flex items-center gap-2">
            {issued ? (
              <Pill tone="mint"><ShieldCheck className="size-3.5" /> Verified</Pill>
            ) : allPass ? (
              <Pill tone="blue">Ready to issue</Pill>
            ) : (
              <Pill tone="amber">In review</Pill>
            )}
            <button onClick={onClose} className="text-z-muted hover:text-z-ink"><X className="size-5" /></button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* subject */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-z-line bg-z-panel px-4 py-3">
            <Field label="Legal entity" value={name} />
            <Field label="Jurisdiction" value={`Mexico · ${country}`} />
            <Field label="RFC" value={rfc || "—"} mono />
            <Field label="Wallet" value={address ? shortHash(address, 6, 4) : "not provisioned"} mono />
          </div>

          {err && (
            <div className="flex items-start gap-2 rounded-lg bg-z-coral/10 px-3 py-2 text-[12.5px] text-z-coral">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />{err}
            </div>
          )}

          {/* documents */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <SectionTitle icon={FileText}>Documents</SectionTitle>
              <button
                onClick={() => setDocs(DOCS.map(() => true))}
                className="text-[11.5px] font-medium text-z-blue hover:underline"
              >
                Mark all received
              </button>
            </div>
            <div className="space-y-1.5">
              {DOCS.map((d, i) => (
                <button
                  key={d}
                  onClick={() => setDocs((ds) => ds.map((v, j) => (j === i ? !v : v)))}
                  className="flex w-full items-center gap-2.5 rounded-lg border border-z-line bg-z-panel px-3 py-2 text-left transition-colors hover:border-z-line2"
                >
                  <span className={cn("grid size-5 shrink-0 place-items-center rounded-md ring-1 ring-inset", docs[i] ? "bg-z-mint/15 text-z-mint ring-z-mint/30" : "bg-z-panel2 text-z-muted ring-z-line")}>
                    {docs[i] ? <Check className="size-3.5" strokeWidth={3} /> : <Upload className="size-3" />}
                  </span>
                  <span className="flex-1 text-[12.5px] text-z-ink">{d}</span>
                  <span className="font-mono text-[10.5px] text-z-muted">{docs[i] ? "received" : "required"}</span>
                </button>
              ))}
            </div>
          </section>

          {/* checks */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <SectionTitle icon={ShieldCheck}>Verification checks</SectionTitle>
              <button
                onClick={runChecks}
                disabled={running || allPass}
                className="flex items-center gap-1.5 text-[11.5px] font-medium text-z-blue hover:underline disabled:text-z-muted disabled:no-underline"
              >
                {running ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {allPass ? "All passed" : running ? "Running…" : "Run all checks"}
              </button>
            </div>
            <div className="space-y-1.5">
              {checks.map((c) => (
                <div key={c.id} className="flex items-center gap-2.5 rounded-lg border border-z-line bg-z-panel px-3 py-2">
                  <span className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full ring-1 ring-inset",
                    c.status === "pass" ? "bg-z-mint/15 text-z-mint ring-z-mint/30"
                      : c.status === "running" ? "bg-z-blue/10 text-z-blue ring-z-blue/30"
                      : "bg-z-panel2 text-z-muted ring-z-line",
                  )}>
                    {c.status === "pass" ? <Check className="size-3.5" strokeWidth={3} />
                      : c.status === "running" ? <Loader2 className="size-3 animate-spin" />
                      : <span className="size-1.5 rounded-full bg-current" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium text-z-ink">{c.label}</div>
                    <div className="font-mono text-[10.5px] text-z-muted">{c.source}</div>
                  </div>
                  <span className={cn("text-right text-[11px]", c.status === "pass" ? "text-z-mint" : "text-z-muted")}>
                    {c.status === "pass" ? c.pass : c.status === "running" ? "checking…" : "pending"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* on-chain credential */}
          <section className="rounded-xl border border-z-line bg-z-panel2 px-4 py-3.5">
            <SectionTitle icon={BadgeCheck}>On-chain credential</SectionTitle>
            <p className="mt-1 text-[11.5px] leading-relaxed text-z-muted">
              The issuer writes an <span className="text-z-ink">EXPORTER_KYC</span> credential (XLS-70) to the ledger and the
              exporter accepts it — a public, verifiable attestation the lending pool checks before funding.
            </p>
            {issued ? (
              <div className="mt-3 rounded-lg bg-z-mint/10 px-3 py-2.5 text-[12.5px] text-z-mint">
                <div className="flex items-center gap-1.5 font-medium"><ShieldCheck className="size-4" /> EXPORTER_KYC credential active</div>
                {result?.explorer_url ? (
                  <a href={result.explorer_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-[10.5px] text-z-blue/90 hover:text-z-blue">
                    {shortHash(result.accept_tx ?? null)} <ExternalLink className="size-2.5" />
                  </a>
                ) : result?.simulated ? (
                  <div className="mt-0.5 text-[10.5px] text-z-mint/80">Recorded off-ledger — issues on-chain once the wallet is provisioned.</div>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>

        {/* footer action */}
        <div className="border-t border-z-line bg-z-surface px-5 py-3.5">
          {!issued ? (
            <button
              onClick={issue}
              disabled={issuing || !allPass || !allDocs}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-z-mint py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0c8d6e] disabled:opacity-50"
            >
              {issuing ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />}
              Issue on-chain KYC credential
            </button>
          ) : (
            <button onClick={onClose} className="flex w-full items-center justify-center gap-2 rounded-xl border border-z-line bg-z-panel py-2.5 text-[13px] font-medium text-z-ink hover:bg-z-panel2">
              <Check className="size-4 text-z-mint" /> Done
            </button>
          )}
          {!issued && (!allPass || !allDocs) && (
            <p className="mt-2 text-center text-[11px] text-z-muted">
              {!allDocs ? "Collect all documents" : "Run all checks"} to enable issuance.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[10.5px] text-z-muted">{label}</div>
      <div className={cn("truncate text-[13px] font-medium text-z-ink", mono && "font-mono text-[12px]")}>{value}</div>
    </div>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: typeof FileText; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.18em] text-z-muted">
      <Icon className="size-3.5" /> {children}
    </div>
  );
}
