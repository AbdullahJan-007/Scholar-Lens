import type { ReactNode } from "react";
import { clsx } from "clsx";

type BadgeTone = "primary" | "verified" | "accent" | "warning" | "danger" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  primary: "bg-sl-primary-soft text-sl-primary border-sl-primary/20",
  verified: "bg-sl-verified-soft text-sl-verified border-sl-verified/20",
  accent: "bg-sl-accent-soft text-sl-accent border-sl-accent/20",
  warning: "bg-sl-warning-soft text-sl-warning border-sl-warning/25",
  danger: "bg-sl-danger-soft text-sl-on-danger-soft border-sl-danger/25",
  neutral: "bg-sl-subtle text-sl-muted border-sl-border",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold leading-tight whitespace-nowrap shrink-0",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
