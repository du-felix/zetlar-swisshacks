import { useCallback, useEffect, useRef, useState } from "react";
import { Building2, Check, FileText, Loader2, ShieldCheck, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BankCard, SectionLabel } from "../components/bank";
import { getTenant } from "../../dashboard/data/mock";
import {
  deleteKycDocument, listKycDocuments, uploadKycDocument, type KycDocument,
} from "../../dashboard/data/api";
import { useLang } from "../i18n";

const DOCS = [
  { key: "constancia" },
  { key: "acta" },
  { key: "rep_id" },
  { key: "address" },
  { key: "bank" },
];

export function Verification({ tenantId }: { tenantId: string }) {
  const { t } = useLang();
  const tenant = getTenant(tenantId)!;
  const subject = tenant.name;
  const [docs, setDocs] = useState<Record<string, KycDocument>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await listKycDocuments(subject);
      const m: Record<string, KycDocument> = {};
      for (const d of list) if (!m[d.doc_type]) m[d.doc_type] = d; // newest first
      setDocs(m);
    } catch { /* empty */ } finally { setLoading(false); }
  }, [subject]);
  useEffect(() => { load(); }, [load]);

  const uploaded = DOCS.filter((d) => docs[d.key]).length;
  const complete = uploaded === DOCS.length;

  async function upload(key: string, file: File) {
    setBusy(key);
    try { await uploadKycDocument(subject, key, file, tenant.name); await load(); }
    finally { setBusy(null); }
  }
  async function remove(key: string) {
    const d = docs[key];
    if (!d) return;
    setBusy(key);
    try { await deleteKycDocument(subject, d.id); await load(); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-[27px] font-medium tracking-tight text-bank-ink">{t.vrf.heading}</h1>
        <p className="text-[14px] text-bank-muted">{t.vrf.subtitle}</p>
      </div>

      {/* business profile */}
      <BankCard className="p-5">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-bank-navy text-white"><Building2 className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <div className="font-serif text-[18px] font-medium text-bank-ink">{tenant.name}</div>
            <div className="mt-2 grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">
              <ProfileRow k="RFC" v={tenant.rfc} mono />
              <ProfileRow k={t.vrf.address} v={tenant.city} />
              <ProfileRow k={t.vrf.country} v={t.vrf.mexico} />
              <ProfileRow k={t.vrf.status} v={complete ? t.vrf.complete : t.vrf.docsCount.replace("{n}", String(uploaded)).replace("{total}", String(DOCS.length))} />
            </div>
          </div>
          <StatusBadge complete={complete} any={uploaded > 0} />
        </div>
      </BankCard>

      {/* document checklist */}
      <div className="space-y-3">
        <SectionLabel>{t.vrf.documents}</SectionLabel>
        {loading ? (
          <BankCard className="flex items-center justify-center gap-2 py-10 text-[14px] text-bank-muted">
            <Loader2 className="size-4 animate-spin" /> {t.vrf.loading}
          </BankCard>
        ) : (
          DOCS.map((d) => (
            <DocRow key={d.key} doc={d} uploaded={docs[d.key]} busy={busy === d.key}
              onUpload={(f) => upload(d.key, f)} onRemove={() => remove(d.key)} />
          ))
        )}
      </div>

      <p className="flex items-center gap-1.5 text-[12px] text-bank-muted">
        <ShieldCheck className="size-3.5 text-bank-mint" />
        {t.vrf.privacy}
      </p>
    </div>
  );
}

function ProfileRow({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-20 shrink-0 text-bank-muted">{k}</span>
      <span className={cn("text-bank-ink", mono && "font-mono tracking-wide")}>{v}</span>
    </div>
  );
}

function StatusBadge({ complete, any }: { complete: boolean; any: boolean }) {
  const { t } = useLang();
  const [label, cls] = complete
    ? [t.vrf.statusReview, "bg-bank-bluebg text-bank-blue"]
    : any
      ? [t.vrf.statusIncomplete, "bg-bank-amberbg text-bank-amber"]
      : [t.vrf.statusPending, "bg-bank-soft text-bank-muted"];
  return <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium", cls)}>{label}</span>;
}

function DocRow({
  doc, uploaded, busy, onUpload, onRemove,
}: {
  doc: { key: string };
  uploaded?: KycDocument;
  busy: boolean;
  onUpload: (f: File) => void;
  onRemove: () => void;
}) {
  const { t } = useLang();
  const inputRef = useRef<HTMLInputElement>(null);
  const done = !!uploaded;
  const meta = t.vrf.docs[doc.key as keyof typeof t.vrf.docs];
  return (
    <BankCard className="flex items-center gap-4 p-4">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg",
        done ? "bg-bank-mintbg text-bank-mint" : "bg-bank-soft text-bank-muted")}>
        {done ? <Check className="size-5" /> : <FileText className="size-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium text-bank-ink">{meta.name}</div>
        <div className="truncate text-[12.5px] text-bank-muted">
          {done ? uploaded!.original_name || t.vrf.uploadedFallback : meta.hint}
        </div>
      </div>
      <input ref={inputRef} type="file" className="hidden"
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} />
      {busy ? (
        <Loader2 className="size-4 animate-spin text-bank-muted" />
      ) : done ? (
        <button onClick={onRemove} className="grid size-8 place-items-center rounded-lg text-bank-muted transition-colors hover:bg-bank-soft hover:text-bank-danger" aria-label={t.vrf.remove}><X className="size-4" /></button>
      ) : (
        <button onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-md border border-bank-line bg-bank-surface px-3.5 py-2 text-[13px] font-medium text-bank-ink transition-colors hover:bg-bank-soft">
          <Upload className="size-3.5" /> {t.vrf.upload}
        </button>
      )}
    </BankCard>
  );
}
