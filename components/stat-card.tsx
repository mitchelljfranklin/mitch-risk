"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useFormatter } from "next-intl";

import { SparklineSvg } from "@/components/sparkline";
import { cn } from "@/lib/utils";

type StatTone =
  "neutral" | "accent" | "success" | "warning" | "danger" | "info";
type StatTrend = "up" | "down" | "stable";

const TREND_CONFIG: Record<StatTrend, { icon: string; color: string }> = {
  up: { icon: "↑", color: "text-[var(--rag-green-text)]" },
  down: { icon: "↓", color: "text-[var(--rag-red-text)]" },
  stable: { icon: "→", color: "text-muted-foreground" },
};

const TONE_CLASSES: Record<StatTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  accent: "bg-primary/10 text-primary-text",
  success: "bg-success/10 text-success-text",
  warning: "bg-warning/10 text-warning-text",
  danger: "bg-destructive/10 text-destructive-text",
  info: "bg-info/10 text-info-text",
};

function useCountUp(end: number, durationMs = 800) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (end <= 0) {
      return;
    }

    const start = performance.now();
    let frame: number;

    function tick(now: number) {
      const elapsed = now - start;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(progress < 1 ? Math.round(eased * end) : end);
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
  value: number;
  suffix?: string;
  format?: "number" | "percent";
  trend?: StatTrend;
  sparklineData?: number[];
  icon?: ReactNode;
  tone?: StatTone;
  note?: string;
};

export function StatCard({
  label,
  value,
  suffix,
  format = "number",
  trend,
  sparklineData,
  icon,
  tone = "neutral",
  note,
}: StatCardProps) {
  const formatter = useFormatter();
  const animated = useCountUp(value);
  const trendConfig = trend ? TREND_CONFIG[trend] : null;

  const formattedValue =
    format === "percent"
      ? formatter.number(animated / 100, {
          style: "percent",
          maximumFractionDigits: 0,
        })
      : formatter.number(animated);
  const display = suffix ? `${formattedValue} ${suffix}` : formattedValue;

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
        <p className="font-subtext text-2xl leading-tight font-bold tabular-nums">
          {display}
          {trendConfig ? (
            <span className={cn("ms-1 text-sm", trendConfig.color)}>
              {trendConfig.icon}
            </span>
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

type ScoreStatCardProps = {
  label: string;
  score: number | null;
  trend?: StatTrend;
  sparklineData?: number[];
  icon?: ReactNode;
  tone?: StatTone;
};

export function ScoreStatCard({
  label,
  score,
  trend,
  sparklineData,
  icon,
  tone = "neutral",
}: ScoreStatCardProps) {
  const formatter = useFormatter();
  const numericScore = score !== null ? Math.round(score * 100) : 0;
  const animated = useCountUp(numericScore);

  const colorClass =
    score !== null
      ? score >= 0.85
        ? "text-[var(--rag-green-text)]"
        : score >= 0.6
          ? "text-[var(--rag-amber-text)]"
          : "text-[var(--rag-red-text)]"
      : "text-muted-foreground";
  const trendConfig = trend ? TREND_CONFIG[trend] : null;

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
            : "—"}
          {trendConfig ? (
            <span className={cn("ms-1 text-sm", trendConfig.color)}>
              {trendConfig.icon}
            </span>
          ) : null}
        </p>
        <p className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
          {label}
        </p>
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
