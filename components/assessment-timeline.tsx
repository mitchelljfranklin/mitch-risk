"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { SectionCard } from "@/components/section-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Day = { date: string; count: number };

const TIME_RANGES = [
  { value: "90d", days: 90 },
  { value: "30d", days: 30 },
  { value: "7d", days: 7 },
] as const;

export function AssessmentTimeline({ days }: { days: Day[] }) {
  const translations = useTranslations("Dashboard.charts.activity");
  const dateFormatter = useFormatter();
  const [timeRange, setTimeRange] = useState("90d");

  const countConfig = {
    count: {
      label: translations("assessments"),
      color: "var(--primary)",
    },
  };

  function formatChartDate(date: string): string {
    return dateFormatter.dateTime(new Date(date), {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatChartTick(date: string): string {
    return dateFormatter.dateTime(new Date(date), {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  }

  const referenceDate = new Date(
    `${days[days.length - 1]?.date ?? "2026-01-01"}T00:00:00.000Z`,
  );
  const selectedRange =
    TIME_RANGES.find((range) => range.value === timeRange) ?? TIME_RANGES[0];
  const keepSince = new Date(referenceDate);
  keepSince.setUTCDate(
    keepSince.getUTCDate() - Math.max(0, selectedRange.days - 1),
  );
  const sinceDate = keepSince.toISOString().slice(0, 10);

  const filteredData = days.filter((day) => day.date >= sinceDate);
  const hasData = filteredData.some((day) => day.count > 0);
  const firstDay = filteredData[0];
  const lastDay = filteredData[filteredData.length - 1];
  const rangeLabel =
    firstDay && lastDay
      ? `${formatChartDate(firstDay.date)} – ${formatChartDate(lastDay.date)}`
      : translations("noActivity");

  return (
    <SectionCard
      title={translations("title")}
      description={
        <span className="flex flex-wrap items-center gap-x-1.5">
          <span>{translations("description")}</span>
          <span aria-hidden="true">·</span>
          <span>{rangeLabel}</span>
        </span>
      }
      actions={
        <Select value={timeRange} onValueChange={setTimeRange}>
          <SelectTrigger
            className="w-[160px]"
            aria-label={translations("timeRange")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TIME_RANGES.map((range) => (
              <SelectItem key={range.value} value={range.value}>
                {translations(`ranges.${range.value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      {!hasData ? (
        <p
          className="text-muted-foreground py-10 text-center text-sm"
          role="status"
        >
          {translations("noActivity")}
        </p>
      ) : (
        <ChartContainer
          config={countConfig}
          role="img"
          aria-label={`${translations("title")}: ${filteredData
            .map((day) => `${formatChartDate(day.date)} ${day.count}`)
            .join(", ")}`}
          className="aspect-auto h-[200px] w-full"
        >
          <AreaChart
            data={filteredData}
            margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id="fillAssessments" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--color-count)"
                  stopOpacity={0.8}
                />
                <stop
                  offset="95%"
                  stopColor="var(--color-count)"
                  stopOpacity={0.1}
                />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
              tickFormatter={(value: string) => formatChartTick(value)}
            />
            <YAxis
              allowDecimals={false}
              width={28}
              tickLine={false}
              axisLine={false}
            />
            <ChartTooltip
              cursor={false}
              content={
                <ChartTooltipContent
                  labelFormatter={(labelValue: unknown) =>
                    formatChartDate(labelValue as string)
                  }
                  indicator="dot"
                />
              }
            />
            <Area
              dataKey="count"
              type="natural"
              fill="url(#fillAssessments)"
              stroke="var(--color-count)"
            />
          </AreaChart>
        </ChartContainer>
      )}
    </SectionCard>
  );
}
