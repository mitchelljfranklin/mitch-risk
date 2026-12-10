"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const TEMPLATE_STATUS_CLASSES: Record<string, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  PUBLISHED: "bg-success/10 text-success-text",
  ARCHIVED: "bg-muted text-muted-foreground",
};

export function TemplateStatusBadge({ status }: { status: string }) {
  const translations = useTranslations("Templates.statuses");
  const label = translations.has(status)
    ? translations(status)
    : status.toLowerCase();

  return (
    <Badge
      variant="secondary"
      className={cn(
        "text-xs",
        TEMPLATE_STATUS_CLASSES[status] ?? "bg-muted text-muted-foreground",
      )}
    >
      {label}
    </Badge>
  );
}
