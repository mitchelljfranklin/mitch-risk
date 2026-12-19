import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { StackedProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import { cn } from "@/lib/utils";

const GREEN_FILL = "bg-[var(--rag-green)]";
const AMBER_FILL = "bg-[var(--rag-amber)]";
const RED_FILL = "bg-[var(--rag-red)]";
const UNSCORED_FILL = "bg-[var(--rag-unscored)]";

type ScoreDistribution = {
  green: number;
  amber: number;
  red: number;
  unscored: number;
};

type RagThresholdPercentages = {
  greenPercent: number;
  amberPercent: number;
};

type PortfolioHealthCardProps = {
  scoreDistribution: ScoreDistribution;
  ragThresholds: RagThresholdPercentages;
};

export async function PortfolioHealthCard({
  scoreDistribution,
  ragThresholds,
}: PortfolioHealthCardProps) {
  const translations = await getTranslations("Dashboard.charts");
  const dashboardTranslations = await getTranslations("Dashboard");

  const bands = [
    {
      key: "green",
      label: translations("rag.green"),
      count: scoreDistribution.green,
      className: GREEN_FILL,
    },
    {
      key: "amber",
      label: translations("rag.amber"),
      count: scoreDistribution.amber,
      className: AMBER_FILL,
    },
    {
      key: "red",
      label: translations("rag.red"),
      count: scoreDistribution.red,
      className: RED_FILL,
    },
    {
      key: "unscored",
      label: translations("rag.unscored"),
      count: scoreDistribution.unscored,
      className: UNSCORED_FILL,
    },
  ];
  const totalVendors = bands.reduce((sum, band) => sum + band.count, 0);
  const segments = bands.map((band) => ({
    key: band.key,
    value: band.count,
    className: band.className,
  }));
  const rows = bands.map((band) => ({
    ...band,
    percent:
      totalVendors > 0 ? Math.round((band.count / totalVendors) * 100) : 0,
  }));
  const accessibleLabel = `${translations("portfolioHealth")}: ${bands
    .map((band) => `${band.label} ${band.count}`)
    .join(", ")}`;

  return (
    <SectionCard
      title={translations("portfolioHealth")}
      description={translations("ragThresholds", {
        green: ragThresholds.greenPercent,
        amber: ragThresholds.amberPercent,
      })}
    >
      {totalVendors === 0 ? (
        <EmptyState
          compact
          icon="vendors"
          title={dashboardTranslations("emptyReadOnly")}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-baseline gap-1.5">
            <span className="font-subtext text-2xl leading-none font-bold tabular-nums">
              {totalVendors}
            </span>
            <span className="text-muted-foreground text-sm">
              {translations("vendors")}
            </span>
          </div>
          <StackedProgressBar segments={segments} label={accessibleLabel} />
          <ul className="flex flex-col gap-2">
            {rows.map((row) => (
              <li
                key={row.key}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "size-2.5 shrink-0 rounded-full",
                      row.className,
                    )}
                  />
                  <span className="font-medium">{row.label}</span>
                </span>
                <span className="text-muted-foreground font-subtext shrink-0 text-xs tabular-nums">
                  {translations("vendorShare", {
                    count: row.count,
                    percent: row.percent,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}
