import type { ReactNode } from "react";

import { SectionCard } from "@/components/section-card";
import { cn } from "@/lib/utils";

type DataTableShellProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

export function DataTableShell({
  title,
  description,
  actions,
  footer,
  children,
}: DataTableShellProps) {
  return (
    <SectionCard
      title={title}
      description={description}
      actions={actions}
      flush
    >
      {children}
      {footer ? (
        <div className="border-border/60 border-t px-6 py-4">{footer}</div>
      ) : null}
    </SectionCard>
  );
}

type TableFrameProps = {
  children: ReactNode;
  busy?: boolean;
  embedded?: boolean;
  className?: string;
};

export function TableFrame({
  children,
  busy = false,
  embedded = false,
  className,
}: TableFrameProps) {
  return (
    <div
      aria-busy={busy || undefined}
      className={cn(
        "overflow-x-auto",
        embedded ? undefined : "border-border/60 rounded-xl border",
        busy && "pointer-events-none opacity-60",
        className,
      )}
    >
      {children}
    </div>
  );
}
