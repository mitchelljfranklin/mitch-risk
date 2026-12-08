import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SectionCardProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
};

export function SectionCard({
  title,
  description,
  actions,
  flush = false,
  children,
  className,
}: SectionCardProps) {
  const hasHeader =
    title !== undefined || description !== undefined || actions !== undefined;

  return (
    <section
      className={cn(
        "border-border/60 bg-card overflow-hidden rounded-xl border shadow-sm",
        className,
      )}
    >
      {hasHeader ? (
        <div className="border-border/60 flex items-start gap-3 border-b px-6 py-4">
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
            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
      <div className={flush ? undefined : "p-6"}>{children}</div>
    </section>
  );
}
