import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type PageHeaderProps = {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({
  icon: Icon,
  title,
  description,
  meta,
  actions,
}: PageHeaderProps) {
  return (
    <div className="rounded-header bg-muted/70 flex flex-wrap items-center gap-3 p-3">
      {Icon ? (
        <div className="bg-card text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl shadow-sm">
          <Icon className="size-5" />
        </div>
      ) : null}
      <div className="min-w-0 flex-1 basis-60">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>
        ) : null}
        {meta ? (
          <div className="text-muted-foreground mt-1 text-sm">{meta}</div>
        ) : null}
      </div>
      {actions ? (
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
