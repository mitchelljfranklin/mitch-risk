"use client";

import { useTranslations } from "next-intl";
import { Cell, Label, Pie, PieChart } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { SectionCard } from "@/components/section-card";

const GREEN_FILL = "var(--rag-green)";
const AMBER_FILL = "var(--rag-amber)";
const RED_FILL = "var(--rag-red)";
const UNSCORED_FILL = "var(--rag-unscored)";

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

export function PortfolioHealthCard({
  scoreDistribution,
  ragThresholds,
}: PortfolioHealthCardProps) {
  const translations = useTranslations("Dashboard.charts");
  const dashboardTranslations = useTranslations("Dashboard");

  const donutConfig = {
    green: { label: translations("rag.green"), color: GREEN_FILL },
    amber: { label: translations("rag.amber"), color: AMBER_FILL },
    red: { label: translations("rag.red"), color: RED_FILL },
    unscored: { label: translations("rag.unscored"), color: UNSCORED_FILL },
  };

  const donutData = [
    { name: "green", value: scoreDistribution.green, fill: GREEN_FILL },
    { name: "amber", value: scoreDistribution.amber, fill: AMBER_FILL },
    { name: "red", value: scoreDistribution.red, fill: RED_FILL },
    {
      name: "unscored",
      value: scoreDistribution.unscored,
      fill: UNSCORED_FILL,
    },
  ].filter((datum) => datum.value > 0);
  const totalVendors =
    scoreDistribution.green +
    scoreDistribution.amber +
    scoreDistribution.red +
    scoreDistribution.unscored;

  return (
    <SectionCard
      title={translations("portfolioHealth")}
      description={translations("ragThresholds", {
        green: ragThresholds.greenPercent,
        amber: ragThresholds.amberPercent,
      })}
    >
      {totalVendors === 0 ? (
        <p className="text-muted-foreground text-sm">
          {dashboardTranslations("emptyReadOnly")}
        </p>
      ) : (
        <>
          <ChartContainer
            config={donutConfig}
            role="img"
            aria-label={`${translations("portfolioHealth")}: ${donutData
              .map(
                (datum) =>
                  `${donutConfig[datum.name as keyof typeof donutConfig]?.label ?? datum.name} ${datum.value}`,
              )
              .join(", ")}`}
            className="mx-auto aspect-square max-h-[250px]"
          >
            <PieChart>
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel />}
              />
              <Pie
                data={donutData}
                dataKey="value"
                nameKey="name"
                innerRadius={60}
                strokeWidth={5}
              >
                <Label
                  content={({ viewBox }) => {
                    if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                      return (
                        <text
                          x={viewBox.cx}
                          y={viewBox.cy}
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          <tspan
                            x={viewBox.cx}
                            y={viewBox.cy}
                            className="fill-foreground text-3xl font-bold"
                          >
                            {totalVendors}
                          </tspan>
                          <tspan
                            x={viewBox.cx}
                            y={(viewBox.cy || 0) + 24}
                            className="fill-muted-foreground"
                          >
                            {translations("vendors")}
                          </tspan>
                        </text>
                      );
                    }
                    return null;
                  }}
                />
                {donutData.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} />
                ))}
              </Pie>
            </PieChart>
          </ChartContainer>
          <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs">
            {donutData.map((datum) => (
              <span key={datum.name} className="flex items-center gap-1">
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: datum.fill }}
                />
                {donutConfig[datum.name as keyof typeof donutConfig]?.label}:
                {datum.value}
              </span>
            ))}
          </div>
        </>
      )}
    </SectionCard>
  );
}
