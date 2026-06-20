// Demo recipient (US buyer) directory for the create-invoice flow + status mapping.
import type { ApiInvoice } from "./api";

export const DEMO_BUYERS: { name: string; rating: string }[] = [
  { name: "Caterpillar Inc", rating: "A" },
  { name: "John Deere", rating: "A" },
  { name: "General Motors", rating: "A-" },
  { name: "Cummins", rating: "A" },
  { name: "Honeywell", rating: "A" },
  { name: "Ford Motor Co", rating: "BBB-" },
  { name: "Tesla Inc", rating: "BBB" },
  { name: "Whirlpool", rating: "BBB+" },
  { name: "Lear Corporation", rating: "BBB" },
  { name: "BorgWarner", rating: "BBB" },
  { name: "Stanley Black & Decker", rating: "BBB" },
  { name: "Aptiv PLC", rating: "BBB+" },
  { name: "TE Connectivity", rating: "A-" },
];

export type DisplayStatus = "submitted" | "advanced" | "repaid" | "cancelled";

export function mapStatus(status: ApiInvoice["status"]): DisplayStatus {
  switch (status) {
    case "financed": return "advanced";
    case "settled": return "repaid";
    case "cancelled": return "cancelled";
    default: return "submitted";
  }
}

export const STATUS_LABEL_EN: Record<DisplayStatus, string> = {
  submitted: "In review",
  advanced: "Paid early",
  repaid: "Repaid",
  cancelled: "Cancelled",
};
export const STATUS_LABEL_ES: Record<DisplayStatus, string> = {
  submitted: "En revisión",
  advanced: "Anticipada",
  repaid: "Pagada",
  cancelled: "Cancelada",
};
