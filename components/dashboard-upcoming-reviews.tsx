import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { SectionCard } from "@/components/section-card";
import { type DashboardUpcomingReview } from "@/lib/db/dashboard-overview";
import { cn } from "@/lib/utils";

type UpcomingReviewsCardProps = {
  reviews: DashboardUpcomingReview[];
};

export async function UpcomingReviewsCard({
  reviews,
}: UpcomingReviewsCardProps) {
  const translations = await getTranslations(
    "Dashboard.overview.upcomingReviews",
  );
  const formatter = await getFormatter();

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
    >
      {reviews.length === 0 ? (
        <EmptyState compact icon="calendar" title={translations("empty")} />
      ) : (
        <div className="flex flex-col divide-y">
          {reviews.map((review) => {
            const relativeLabel =
              review.daysUntil === 0
                ? translations("today")
                : translations("days", { count: review.daysUntil });
            const kindLabel =
              review.kind === "recurrence"
                ? translations("recurrence")
                : translations("due");
            const dateLabel = formatter.dateTime(review.date, {
              day: "2-digit",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            });
            return (
              <Link
                key={`${review.assessmentId}-${review.kind}`}
                href={`/assessments/${review.assessmentId}`}
                className="hover:bg-accent/40 flex items-center justify-between gap-3 py-3 transition-colors first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="truncate text-sm font-medium">
                    {review.title}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">
                    <span dir="auto">{review.vendorName}</span> · {kindLabel} ·{" "}
                    {dateLabel}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                    review.daysUntil === 0
                      ? "bg-warning/10 text-warning-text"
                      : "bg-muted text-muted-foreground",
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
