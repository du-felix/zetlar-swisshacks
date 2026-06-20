import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import type { Stage } from "../../dashboard/data/types";

export function BankCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("bank-shadow rounded-lg border border-bank-line bg-bank-surface", className)}>
      {children}
    </div>
  );
}

/**
 * A modal overlay rendered through a portal to <body>, so its full-screen
 * backdrop escapes any transformed/animated ancestor (e.g. the route-transition
 * wrapper) and actually covers the whole viewport. Click the backdrop to close.
 */
export function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-bank-ink/40 p-4 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      {children}
    </div>,
    document.body,
  );
}

export function BankButton({
  children,
  onClick,
  variant = "primary",
  className,
  type = "button",
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
  type?: "button" | "submit";
  disabled?: boolean;
}) {
  const styles = {
    // Navy primary (AA-legible white text); bronze reserved as the refined accent.
    primary: "bg-bank-navy text-white hover:bg-[#0e1437] shadow-sm",
    secondary: "border border-bank-line bg-bank-surface text-bank-ink hover:bg-bank-soft",
    ghost: "text-bank-bronze hover:bg-bank-bronzebg",
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-[14px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bank-bronze disabled:opacity-50",
        styles,
        className,
      )}
    >
      {children}
    </button>
  );
}

const stageTone: Record<Stage, string> = {
  submitted: "bg-bank-soft text-bank-muted",
  verifying: "bg-bank-amberbg text-bank-amber",
  buyer_confirmed: "bg-bank-bluebg text-bank-blue",
  approved: "bg-bank-bluebg text-bank-blue",
  advanced: "bg-bank-mintbg text-bank-mint",
  maturing: "bg-bank-mintbg text-bank-mint",
  repaid: "bg-bank-mintbg text-bank-mint",
  disputed: "bg-bank-dangerbg text-bank-danger",
};

export function StageBadge({ stage, label }: { stage: Stage; label: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium", stageTone[stage])}>
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cn("text-[15px] font-semibold tracking-tight text-bank-ink", className)}>{children}</h3>;
}
