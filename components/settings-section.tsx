import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type SettingsSectionProps = {
  icon: LucideIcon;
  title?: ReactNode;
  description?: ReactNode;
  flush?: boolean;
  children: ReactNode;
};

export function SettingsSection({
  icon: Icon,
  title,
  description,
  flush = false,
  children,
}: SettingsSectionProps) {
  const hasHeader = title !== undefined || description !== undefined;

  return (
    <section className="border-border/60 bg-card overflow-hidden rounded-xl border shadow-sm">
      {hasHeader ? (
        <div className="border-border/60 bg-muted/60 flex items-start gap-3 border-b px-6 py-4">
          <div className="border-border/60 bg-card text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg border shadow-sm">
            <Icon className="size-4" />
          </div>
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
        </div>
      ) : null}
      <div className={flush ? undefined : "flex flex-col gap-4 p-6"}>
        {children}
      </div>
    </section>
  );
}
