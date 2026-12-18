"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { SectionCard } from "@/components/section-card";
import {
  type MonthlyFindingTrendPoint,
  type MonthlyScoreTrendPoint,
} from "@/lib/dashboard-overview";
import { ragBand } from "@/lib/dashboard-insights";
import { cn, type ScoreThresholds } from "@/lib/utils";

type RiskPostureMode = "score" | "findings";

type RiskPostureCardProps = {
  scoreTrend: MonthlyScoreTrendPoint[];
  findingsTrend: MonthlyFindingTrendPoint[];
  targetScorePercent: number;
  thresholds: ScoreThresholds;
};

const MODES: RiskPostureMode[] = ["score", "findings"];

function utcMonthStart(month: string): Date {
  const [yearPart, monthPart] = month.split("-");
  return new Date(Date.UTC(Number(yearPart), Number(monthPart) - 1, 1));
}

export function RiskPostureCard({
  scoreTrend,
  findingsTrend,
  targetScorePercent,
  thresholds,
}: RiskPostureCardProps) {
  const translations = useTranslations("Dashboard.overview.riskPosture");
  const formatter = useFormatter();
  const [mode, setMode] = useState<RiskPostureMode>("score");

  const findingsByMonth = new Map(
    findingsTrend.map((point) => [point.month, point]),
  );
  const chartData = scoreTrend.map((point) => {
    const findings = findingsByMonth.get(point.month);
    return {
      month: point.month,
      averageScore: point.averageScore,
      newCount: findings?.newCount ?? 0,
      resolvedCount: findings?.resolvedCount ?? 0,
    };
  });
  const hasScoreValues = scoreTrend.some(
    (point) => point.averageScore !== null,
  );

  let latestScore: number | null = null;
  for (const point of scoreTrend) {
    if (point.averageScore !== null) {
      latestScore = point.averageScore;
    }
  }
  const scoreBand = ragBand(latestScore, thresholds);
  const scoreLineColor =
    scoreBand === "green"
      ? "var(--rag-green)"
      : scoreBand === "amber"
        ? "var(--rag-amber)"
        : scoreBand === "red"
          ? "var(--rag-red)"
          : "var(--rag-unscored)";
  const scoreConfig = {
    averageScore: {
      label: translations("scoreSeries"),
      color: scoreLineColor,
    },
  };
  const findingsConfig = {
    newCount: {
      label: translations("newFindings"),
      color: "var(--destructive)",
    },
    resolvedCount: {
      label: translations("resolvedFindings"),
      color: "var(--success)",
    },
  };

  function formatMonthTick(month: string): string {
    return formatter.dateTime(utcMonthStart(month), {
      month: "short",
      timeZone: "UTC",
    });
  }

  function formatMonthLabel(month: string): string {
    return formatter.dateTime(utcMonthStart(month), {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  const scoreSummary = scoreTrend
    .map((point) => {
      const value =
        point.averageScore === null
          ? translations("emptyValue")
          : `${point.averageScore}%`;
      return `${formatMonthLabel(point.month)}: ${value}`;
    })
    .join(", ");
  const findingsSummary = chartData
    .map(
      (point) =>
        `${formatMonthLabel(point.month)}: ${point.newCount} ${translations("newFindings")}, ${point.resolvedCount} ${translations("resolvedFindings")}`,
    )
    .join(", ");

  const chartLabel =
    mode === "score"
      ? translations("scoreChartLabel", {
          summary: scoreSummary,
          percent: targetScorePercent,
        })
      : translations("findingsChartLabel", { summary: findingsSummary });

  return (
    <SectionCard
      title={translations("title")}
      description={
        mode === "score"
          ? translations("descriptionScore")
          : translations("descriptionFindings")
      }
      actions={
        <div
          role="group"
          aria-label={translations("modeLabel")}
          className="bg-muted flex items-center rounded-lg p-1"
        >
          {MODES.map((candidateMode) => (
            <Button
              key={candidateMode}
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={mode === candidateMode}
              onClick={() => setMode(candidateMode)}
              className={cn(
                "h-7 px-2.5",
                mode === candidateMode
                  ? "bg-card hover:bg-card shadow-sm"
                  : "text-muted-foreground",
              )}
            >
              {translations(candidateMode)}
            </Button>
          ))}
        </div>
      }
    >
      {mode === "score" ? (
        hasScoreValues ? (
          <ChartContainer
            config={scoreConfig}
            role="img"
            aria-label={chartLabel}
            className="aspect-auto h-[280px] w-full"
          >
            <AreaChart
              data={chartData}
              margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient
                  id="riskPostureScoreFill"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="5%"
                    stopColor="var(--color-averageScore)"
                    stopOpacity={0.35}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--color-averageScore)"
                    stopOpacity={0.05}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={formatMonthTick}
              />
              <YAxis
                domain={[0, 100]}
                width={42}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value: number) => `${value}%`}
              />
              <ReferenceLine
                y={targetScorePercent}
                stroke="var(--rag-green)"
                strokeDasharray="5 5"
                label={{
                  value: translations("target", {
                    percent: targetScorePercent,
                  }),
                  position: "insideTopRight",
                  fill: "var(--muted-foreground)",
                  fontSize: 12,
                }}
              />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    indicator="line"
                    labelFormatter={(labelValue: unknown) =>
                      formatMonthLabel(String(labelValue))
                    }
                    formatter={(value: unknown) =>
                      typeof value === "number"
                        ? `${value}%`
                        : translations("emptyValue")
                    }
                  />
                }
              />
              <Area
                dataKey="averageScore"
                type="monotone"
                connectNulls={false}
                fill="url(#riskPostureScoreFill)"
                stroke="var(--color-averageScore)"
                strokeWidth={2}
                dot={{
                  r: 3,
                  fill: "var(--color-averageScore)",
                  strokeWidth: 0,
                }}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[280px] items-center justify-center">
            <p className="text-muted-foreground text-sm">
              {translations("noScores")}
            </p>
          </div>
        )
      ) : (
        <>
          <ChartContainer
            config={findingsConfig}
            role="img"
            aria-label={chartLabel}
            className="aspect-auto h-[280px] w-full"
          >
            <BarChart
              data={chartData}
              margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={formatMonthTick}
              />
              <YAxis
                allowDecimals={false}
                width={32}
                tickLine={false}
                axisLine={false}
              />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    indicator="dot"
                    labelFormatter={(labelValue: unknown) =>
                      formatMonthLabel(String(labelValue))
                    }
                  />
                }
              />
              <Bar
                dataKey="newCount"
                fill="var(--color-newCount)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="resolvedCount"
                fill="var(--color-resolvedCount)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="bg-destructive size-2.5 rounded-full" />
              {translations("newFindings")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="bg-success size-2.5 rounded-full" />
              {translations("resolvedFindings")}
            </span>
          </div>
        </>
      )}
    </SectionCard>
  );
}
