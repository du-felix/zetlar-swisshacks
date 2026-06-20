import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { api, type Currency, type Invoice } from "@/lib/api";
import { fmtUSD } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CurrencyToggle } from "@/components/CurrencyToggle";

const isoDay = (offsetDays = 0) =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

export function NewInvoiceDialog({
  exporterId,
  creditorName,
  onCreated,
}: {
  exporterId?: number;
  creditorName?: string;
  onCreated: (inv: Invoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [buyer, setBuyer] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(isoDay(60));
  const [payout, setPayout] = useState<Currency>("MXN");
  const [cfdiUuid, setCfdiUuid] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const reference = `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      const inv = await api.createInvoice({
        reference,
        debtor_name: buyer.trim() || "US Buyer Inc.",
        creditor_name: creditorName || "Aguacates de Michoacán SA",
        amount: String(Number(amount) || 0),
        due_date: due,
        payout_currency: payout,
        advance_rate: "0.95",
        cfdi_uuid: cfdiUuid.trim() || undefined,
        exporter: exporterId,
      });
      toast.success(`Invoice ${inv.reference} submitted`, {
        description: "We're underwriting it now — your offer is ready below.",
      });
      onCreated(inv);
      setOpen(false);
      setBuyer("");
      setAmount("");
      setCfdiUuid("");
    } catch (err) {
      toast.error("Could not submit invoice", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  const advance = (Number(amount) || 0) * 0.95;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus data-icon="inline-start" />
          New invoice
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Submit invoice</DialogTitle>
          <DialogDescription>
            We underwrite it instantly and show your advance offer — choose the
            currency you’re paid in.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="buyer">US buyer (debtor)</Label>
            <Input
              id="buyer"
              placeholder="e.g. Walmart Inc."
              value={buyer}
              onChange={(e) => setBuyer(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="amount">Invoice amount (USD)</Label>
              <Input
                id="amount"
                type="number"
                min="0"
                step="100"
                placeholder="48000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="due">Due date</Label>
              <Input
                id="due"
                type="date"
                min={isoDay(0)}
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cfdi">
              CFDI UUID (folio fiscal){" "}
              <span className="font-normal text-muted-foreground">— optional</span>
            </Label>
            <Input
              id="cfdi"
              placeholder="e.g. A1B2C3D4-5E6F-7890-ABCD-EF1234567890"
              value={cfdiUuid}
              onChange={(e) => setCfdiUuid(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">We validate it against SAT.</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Receive your advance in</Label>
            <CurrencyToggle value={payout} onChange={setPayout} disabled={busy} />
          </div>

          {Number(amount) > 0 && (
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              You receive today:{" "}
              <span className="font-semibold text-success">{fmtUSD(advance)}</span>
              {payout === "MXN" && (
                <span className="text-muted-foreground"> — converted to MXN on-chain via the AMM</span>
              )}
            </div>
          )}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 data-icon="inline-start" className="animate-spin" />}
              Submit invoice
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
