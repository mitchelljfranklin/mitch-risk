import { Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function InfoCallout({
  title,
  children,
  tone = "info",
  className,
}: {
  title?: string;
  children: ReactNode;
  tone?: "info" | "warning" | "neutral";
  className?: string;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-lg border p-3 text-sm",
        tone === "info" && "border-info/25 bg-info/5",
        tone === "warning" && "border-warning/30 bg-warning/10",
        tone === "neutral" && "border-border/60 bg-muted/30",
        className,
      )}
    >
      <span
        className={cn(
          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
          tone === "warning"
            ? "bg-warning/15 text-warning-text"
            : tone === "neutral"
              ? "bg-muted text-muted-foreground"
              : "bg-info/10 text-info-text",
        )}
      >
        <Icon aria-hidden="true" className="size-3.5" />
      </span>
      <div className="min-w-0">
        {title ? <p className="text-foreground font-medium">{title}</p> : null}
        <div
          className={cn(
            "text-muted-foreground text-xs leading-relaxed",
            title && "mt-0.5",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
