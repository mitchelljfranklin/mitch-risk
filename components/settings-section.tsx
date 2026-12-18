import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type SettingsSectionProps = {
  icon: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  children: ReactNode;
};

export function SettingsSection({
  icon: Icon,
  title,
  description,
  actions,
  flush = false,
  children,
}: SettingsSectionProps) {
  return (
    <section className="border-border/60 bg-card overflow-hidden rounded-xl border shadow-sm">
      <div className="border-border/60 bg-muted/60 flex flex-wrap items-start gap-3 border-b px-6 py-4">
        <div className="border-border/60 bg-card text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg border shadow-sm">
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{title}</h2>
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
      <div className={flush ? undefined : "flex flex-col gap-4 p-6"}>
        {children}
      </div>
    </section>
  );
}
