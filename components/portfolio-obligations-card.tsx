import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";

import { SectionCard } from "@/components/section-card";
import { type UpcomingKeyDate } from "@/lib/db/dashboard";
import { cn } from "@/lib/utils";

type PortfolioObligationsCardProps = {
  items: UpcomingKeyDate[];
};

export async function PortfolioObligationsCard({
  items,
}: PortfolioObligationsCardProps) {
  const translations = await getTranslations(
    "PortfolioOverview.certificatesContracts",
  );
  const formatter = await getFormatter();

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
    >
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{translations("empty")}</p>
      ) : (
        <div className="flex flex-col divide-y">
          {items.map((item) => {
            const dateLabel = formatter.dateTime(item.date, {
              day: "2-digit",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            });
            const title =
              item.type === "Contract" ? translations("contract") : item.label;
            const relativeLabel =
              item.daysUntil < 0
                ? translations("daysOverdue", {
                    count: Math.abs(item.daysUntil),
                  })
                : item.daysUntil === 0
                  ? translations("today")
                  : translations("inDays", { count: item.daysUntil });
            const relativeClass =
              item.daysUntil < 0
                ? "bg-destructive/10 text-destructive-text"
                : item.daysUntil === 0
                  ? "bg-warning/10 text-warning-text"
                  : "bg-muted text-muted-foreground";
            return (
              <Link
                key={`${item.type}-${item.id}`}
                href={`/vendors/${item.vendorId}`}
                className="hover:bg-accent/40 flex items-center justify-between gap-3 py-3 transition-colors first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{title}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {item.vendorName} · {dateLabel}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                    relativeClass,
                  )}
                >
                  {relativeLabel}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}
