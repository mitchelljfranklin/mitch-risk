import type { ReactNode } from "react";

import { SectionCard } from "@/components/section-card";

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
