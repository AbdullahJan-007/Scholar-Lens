"use client";

import type { ButtonHTMLAttributes } from "react";
import { clsx } from "clsx";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover shadow-[var(--sl-shadow-sm)] active:opacity-90",
  secondary:
    "bg-sl-subtle text-sl-ink border border-sl-border hover:bg-sl-hover active:opacity-90",
  ghost:
    "bg-transparent text-sl-muted hover:bg-sl-subtle hover:text-sl-ink active:opacity-85",
  danger:
    "bg-sl-danger-soft text-sl-on-danger-soft border border-sl-danger/25 hover:bg-sl-danger hover:text-white active:opacity-90",
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "h-9 px-3.5 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-lg",
  icon: "h-9 w-9 p-0 rounded-lg justify-center",
};

/**
 * ui-ux-pro-max Button:
 * - Stable interaction states (no layout-shifting transforms)
 * - Consistent 4/8px sizing & accessible disabled semantics
 */
export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={clsx(
        "inline-flex items-center font-semibold transition-colors duration-150 cursor-pointer select-none whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
}
