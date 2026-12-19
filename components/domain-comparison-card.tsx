import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import { type DomainRadarPoint } from "@/lib/db/compliance";
import { ragProgressClass, type ScoreThresholds } from "@/lib/utils";

export async function DomainComparisonCard({
  points,
  thresholds,
}: {
  points: DomainRadarPoint[];
  thresholds: ScoreThresholds;
}) {
  const translations = await getTranslations("Frameworks.radar");
  const heatmapTranslations = await getTranslations("Frameworks.heatmap");

  return (
    <SectionCard
      title={heatmapTranslations("comparisonTitle")}
      description={heatmapTranslations("comparisonDescription")}
    >
      {points.length === 0 ? (
        <EmptyState
          compact
          icon="frameworks"
          title={heatmapTranslations("emptyDescription")}
        />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-4 text-xs">
              <span className="text-muted-foreground flex items-center gap-1.5">
                <span className="bg-primary size-2.5 rounded-full" />
                {translations("current")}
              </span>
              {points.some((point) => point.previous !== null) ? (
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <span className="bg-muted-foreground/60 size-2.5 rounded-full" />
                  {translations("previous")}
                </span>
              ) : null}
            </div>
            <span className="text-muted-foreground text-xs">
              {heatmapTranslations("methodNote")}
            </span>
          </div>
          {points.map((point) => {
            const previousDelta =
              point.previous === null ? null : point.current - point.previous;
            return (
              <div key={point.domain} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span dir="auto" className="min-w-0 font-medium break-words">
                    {point.domain}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {point.current}%
                    {point.previous !== null ? (
                      <span className="ms-2">
                        · {translations("previousShort")} {point.previous}%
                        {previousDelta !== null && previousDelta !== 0 ? (
                          <span
                            className={
                              previousDelta > 0
                                ? "text-success-text ms-1"
                                : "text-destructive-text ms-1"
                            }
                          >
                            ({previousDelta > 0 ? "+" : ""}
                            {previousDelta}%)
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                </div>
                <ProgressBar
                  value={point.current}
                  label={`${point.domain} ${point.current}%`}
                  className={ragProgressClass(point.currentRatio, thresholds)}
                />
                {point.previous !== null ? (
                  <ProgressBar
                    value={point.previous}
                    label={`${point.domain} ${translations("previousShort")} ${point.previous}%`}
                    className="bg-muted-foreground/40"
                    trackClassName="h-1.5 bg-muted/60"
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}
