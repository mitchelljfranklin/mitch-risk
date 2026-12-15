import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

type FilterBarProps = {
  children: ReactNode;
  trailing?: ReactNode;
  embedded?: boolean;
} & ComponentProps<"form">;

export function FilterBar({
  children,
  trailing,
  embedded = false,
  className,
  ...props
}: FilterBarProps) {
  return (
    <form
      className={cn(
        "flex flex-wrap items-end gap-3",
        embedded
          ? "p-0"
          : "border-border/60 bg-card rounded-xl border p-4 shadow-sm",
        className,
      )}
      {...props}
    >
      {children}
      {trailing ? (
        <div className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2">
          {trailing}
        </div>
      ) : null}
    </form>
  );
}
