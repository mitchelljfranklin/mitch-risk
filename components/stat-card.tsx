"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useFormatter } from "next-intl";
import { Minus, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";

import { SparklineSvg } from "@/components/sparkline";
import {
  cn,
  EMPTY_VALUE,
  ragTextClass,
  type ScoreThresholds,
} from "@/lib/utils";

type StatTone =
  "neutral" | "accent" | "success" | "warning" | "danger" | "info";
type StatTrend = "up" | "down" | "stable";
type TrendPolarity = "positive-up" | "positive-down" | "neutral";

const TREND_ICONS: Record<StatTrend, LucideIcon> = {
  up: TrendingUp,
  down: TrendingDown,
  stable: Minus,
};

function trendColorClass(trend: StatTrend, polarity: TrendPolarity): string {
  if (trend === "stable" || polarity === "neutral") {
    return "text-muted-foreground";
  }
  const isPositive =
    (trend === "up" && polarity === "positive-up") ||
    (trend === "down" && polarity === "positive-down");
  return isPositive ? "text-success-text" : "text-destructive-text";
}

const TONE_CLASSES: Record<StatTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  accent: "bg-primary/10 text-primary-text",
  success: "bg-success/10 text-success-text",
  warning: "bg-warning/10 text-warning-text",
  danger: "bg-destructive/10 text-destructive-text",
  info: "bg-info/10 text-info-text",
};

function useCountUp(end: number, durationMs = 800) {
  const [value, setValue] = useState(end);
  const previousEndRef = useRef(end);

  useEffect(() => {
    const startValue = previousEndRef.current;
    previousEndRef.current = end;

    if (end <= 0 || startValue === end) {
      setValue(end);
      return;
    }

    let frame: number;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      frame = requestAnimationFrame(() => setValue(end));
      return () => cancelAnimationFrame(frame);
    }

    const start = performance.now();

    function tick(now: number) {
      const elapsed = now - start;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(
        progress < 1
          ? Math.round(startValue + (end - startValue) * eased)
          : end,
      );
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [end, durationMs]);

  return end <= 0 ? end : value;
}

type StatCardProps = {
  label: string;
  value?: number | string | null;
  suffix?: string;
  format?: "number" | "percent";
  trend?: StatTrend;
  trendPolarity?: TrendPolarity;
  sparklineData?: number[];
  icon?: ReactNode;
  leading?: ReactNode;
  tone?: StatTone;
  note?: string;
  href?: string;
};

export function StatCard({
  label,
  value,
  suffix,
  format = "number",
  trend,
  trendPolarity = "positive-up",
  sparklineData,
  icon,
  leading,
  tone = "neutral",
  note,
  href,
}: StatCardProps) {
  const formatter = useFormatter();
  const numericValue = typeof value === "number" ? value : 0;
  const animated = useCountUp(numericValue);
  const TrendIcon = trend ? TREND_ICONS[trend] : null;
  const trendTone = trend ? trendColorClass(trend, trendPolarity) : "";
  const hasValue = value !== undefined;

  let display = EMPTY_VALUE;
  if (typeof value === "string") {
    display = suffix ? `${value} ${suffix}` : value;
  } else if (value !== null && value !== undefined) {
    const formattedValue =
      format === "percent"
        ? formatter.number(animated / 100, {
            style: "percent",
            maximumFractionDigits: 0,
          })
        : formatter.number(animated);
    display = suffix ? `${formattedValue} ${suffix}` : formattedValue;
  }

  const card = (
    <div
      className={cn(
        "border-border/60 bg-card flex items-start gap-3 rounded-xl border p-5 shadow-sm transition-colors",
        href && "hover:border-primary/30",
      )}
    >
      {leading ??
        (icon ? (
          <div
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg",
              TONE_CLASSES[tone],
            )}
          >
            {icon}
          </div>
        ) : null)}
      <div className="min-w-0 flex-1">
        {hasValue ? (
          <p className="font-subtext text-2xl leading-tight font-bold tabular-nums">
            {display}
            {TrendIcon ? (
              <TrendIcon
                aria-hidden="true"
                className={cn("ms-1 inline size-4 align-middle", trendTone)}
              />
            ) : null}
          </p>
        ) : null}
        <p className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
          {label}
        </p>
        {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
        {sparklineData && sparklineData.length > 1 ? (
          <SparklineSvg
            data={sparklineData}
            className="text-primary-text/40 mt-2 h-6 w-full"
          />
        ) : null}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        {card}
      </Link>
    );
  }
  return card;
}

type ScoreStatCardProps = {
  label: string;
  score: number | null;
  trend?: StatTrend;
  trendPolarity?: TrendPolarity;
  sparklineData?: number[];
  icon?: ReactNode;
  tone?: StatTone;
  thresholds?: ScoreThresholds;
  note?: string;
};

export function ScoreStatCard({
  label,
  score,
  trend,
  trendPolarity = "positive-up",
  sparklineData,
  icon,
  tone = "neutral",
  thresholds,
  note,
}: ScoreStatCardProps) {
  const formatter = useFormatter();
  const numericScore = score !== null ? Math.round(score * 100) : 0;
  const animated = useCountUp(numericScore);
  const TrendIcon = trend ? TREND_ICONS[trend] : null;
  const trendTone = trend ? trendColorClass(trend, trendPolarity) : "";

  const colorClass = ragTextClass(score, thresholds);

  return (
    <div className="border-border/60 bg-card flex items-start gap-3 rounded-xl border p-5 shadow-sm">
      {icon ? (
        <div
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-lg",
            TONE_CLASSES[tone],
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "font-subtext text-2xl leading-tight font-bold tabular-nums",
            colorClass,
          )}
        >
          {score !== null
            ? formatter.number(animated / 100, {
                style: "percent",
                maximumFractionDigits: 0,
              })
            : EMPTY_VALUE}
          {TrendIcon ? (
            <TrendIcon
              aria-hidden="true"
              className={cn("ms-1 inline size-4 align-middle", trendTone)}
            />
          ) : null}
        </p>
        <p className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
          {label}
        </p>
        {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
        {sparklineData && sparklineData.length > 1 ? (
          <SparklineSvg
            data={sparklineData}
            className="text-primary-text/40 mt-2 h-6 w-full"
          />
        ) : null}
      </div>
    </div>
  );
}
