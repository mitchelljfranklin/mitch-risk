"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  FINDING_STATUS_STYLES,
  SEVERITY_STYLES,
} from "@/lib/schemas/assessment";

export function FindingBadges({
  severity,
  status,
  className,
}: {
  severity: string;
  status: string;
  className?: string;
}) {
  const translations = useTranslations("Common");
  const severityLabel = translations.has(`tiers.${severity}`)
    ? translations(`tiers.${severity}`)
    : severity;
  const statusLabel = translations.has(`findingStatuses.${status}`)
    ? translations(`findingStatuses.${status}`)
    : status;

  return (
    <div
      className={cn("flex shrink-0 flex-wrap items-center gap-2", className)}
    >
      <Badge
        variant="secondary"
        className={
          SEVERITY_STYLES[severity] ?? "bg-muted text-muted-foreground"
        }
      >
        {severityLabel}
      </Badge>
      <Badge
        variant="secondary"
        className={
          FINDING_STATUS_STYLES[status] ?? "bg-muted text-muted-foreground"
        }
      >
        {statusLabel}
      </Badge>
    </div>
  );
}
