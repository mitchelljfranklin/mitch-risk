import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SectionCardProps = {
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  header?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
};

export function SectionCard({
  id,
  title,
  description,
  actions,
  header,
  flush = false,
  children,
  className,
}: SectionCardProps) {
  const hasHeader =
    header !== undefined ||
    title !== undefined ||
    description !== undefined ||
    actions !== undefined;

  return (
    <section
      id={id}
      className={cn(
        "border-border/60 bg-card overflow-hidden rounded-xl border shadow-sm",
        className,
      )}
    >
      {header ? (
        <div className="border-border/60 border-b px-6 py-4">{header}</div>
      ) : hasHeader ? (
        <div className="border-border/60 flex flex-wrap items-start gap-3 border-b px-6 py-4">
          <div className="min-w-0 flex-1">
            {title ? (
              <h2 className="text-base font-semibold">{title}</h2>
            ) : null}
            {description ? (
              <p className="text-muted-foreground mt-0.5 text-sm">
                {description}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className={flush ? undefined : "p-6"}>{children}</div>
    </section>
  );
}
