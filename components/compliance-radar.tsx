"use client";

import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
} from "recharts";
import { useTranslations } from "next-intl";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { SectionCard } from "@/components/section-card";
import { type DomainRadarPoint } from "@/lib/db/compliance";
import { buildShortDomainLabels } from "@/lib/radar-labels";
import { type ScoreThresholds } from "@/lib/utils";

const CURRENT_COLOR = "var(--primary)";
const PREVIOUS_COLOR = "var(--muted-foreground)";

type ComplianceRadarProps = {
  data: DomainRadarPoint[];
  hasPrevious: boolean;
  thresholds: ScoreThresholds;
};

export function ComplianceRadar({
  data,
  hasPrevious,
  thresholds,
}: ComplianceRadarProps) {
  const translations = useTranslations("Frameworks.radar");
  const heatmapTranslations = useTranslations("Frameworks.heatmap");

  if (data.length === 0) {
    return null;
  }

  const radarConfig = {
    current: { label: translations("current"), color: CURRENT_COLOR },
    previous: { label: translations("previous"), color: PREVIOUS_COLOR },
  };

  const shortLabelByDomain = new Map(
    buildShortDomainLabels(data.map((point) => point.domain)).map((label) => [
      label.domain,
      label.shortLabel,
    ]),
  );
  const fullDomainByShortLabel = new Map(
    [...shortLabelByDomain.entries()].map(([domain, shortLabel]) => [
      shortLabel,
      domain,
    ]),
  );
  const chartData = data.map((point) => ({
    ...point,
    shortLabel: shortLabelByDomain.get(point.domain)!,
  }));

  return (
    <SectionCard title={translations("title")}>
      <div
        role="img"
        aria-label={translations("ariaLabel", {
          values: data
            .map((point) => `${point.domain} ${point.current}%`)
            .join(", "),
        })}
      >
        <ChartContainer
          config={radarConfig}
          className="mx-auto aspect-square max-h-[360px]"
        >
          <RadarChart data={chartData} outerRadius="70%">
            <PolarGrid />
            <PolarAngleAxis dataKey="shortLabel" tick={{ fontSize: 11 }} />
            <PolarRadiusAxis
              domain={[0, 100]}
              tickCount={5}
              axisLine={false}
              tick={{ fontSize: 10 }}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  indicator="line"
                  labelFormatter={(value) =>
                    fullDomainByShortLabel.get(String(value)) ?? String(value)
                  }
                  formatter={(value) =>
                    value === null || value === undefined
                      ? "—"
                      : `${String(value)}%`
                  }
                />
              }
            />
            <Radar
              name="current"
              dataKey="current"
              stroke={CURRENT_COLOR}
              fill={CURRENT_COLOR}
              fillOpacity={0.18}
            />
            {hasPrevious ? (
              <Radar
                name="previous"
                dataKey="previous"
                stroke={PREVIOUS_COLOR}
                strokeDasharray="5 4"
                fill={PREVIOUS_COLOR}
                fillOpacity={0.08}
              />
            ) : null}
          </RadarChart>
        </ChartContainer>
      </div>
      {/* Screen-reader table mirroring the chart values */}
      <table className="sr-only">
        <caption>{translations("tableCaption")}</caption>
        <thead>
          <tr>
            <th scope="col">{translations("domain")}</th>
            <th scope="col">{translations("currentShort")}</th>
            {hasPrevious ? (
              <th scope="col">{translations("previousShort")}</th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {data.map((point) => (
            <tr key={point.domain}>
              <th scope="row">{point.domain}</th>
              <td>{point.current}%</td>
              {hasPrevious ? (
                <td>{point.previous === null ? "—" : `${point.previous}%`}</td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs">
        {(["current", "previous"] as const)
          .filter((key) => key === "current" || hasPrevious)
          .map((key) => (
            <span key={key} className="flex items-center gap-1.5">
              {key === "previous" ? (
                <span
                  className="h-0 w-4 border-t-2 border-dashed"
                  style={{ borderColor: radarConfig[key].color }}
                />
              ) : (
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: radarConfig[key].color }}
                />
              )}
              {radarConfig[key].label}
            </span>
          ))}
      </div>
      {!hasPrevious ? (
        <p className="text-muted-foreground mt-2 text-center text-xs">
          {translations("noPrevious")}
        </p>
      ) : null}
      <p className="text-muted-foreground mt-2 text-center text-xs">
        {heatmapTranslations("thresholdNote", {
          green: Math.round(thresholds.green * 100),
          amber: Math.round(thresholds.amber * 100),
        })}
      </p>
    </SectionCard>
  );
}
