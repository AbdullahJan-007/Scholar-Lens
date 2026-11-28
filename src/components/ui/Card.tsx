import type { ReactNode } from "react";
import { clsx } from "clsx";

export function Card({
  className,
  interactive = false,
  children,
}: {
  className?: string;
  interactive?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={clsx(
        "bg-sl-surface border border-sl-border rounded-xl shadow-[var(--sl-shadow-sm)]",
        interactive &&
          "transition-[border-color,box-shadow] duration-150 hover:border-sl-border-strong hover:shadow-[var(--sl-shadow-md)]",
        className,
      )}
    >
      {children}
    </div>
  );
}
