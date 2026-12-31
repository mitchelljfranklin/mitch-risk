"use client";

import { useFormatter } from "next-intl";

import { scoreRingDashOffset } from "@/lib/score-ring";
import {
  cn,
  EMPTY_VALUE,
  ragIndicatorClass,
  ragTextClass,
  type ScoreThresholds,
} from "@/lib/utils";

const RADIUS = 20;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type ScoreRingProps = {
  score: number | null | undefined;
  ariaLabel?: string;
  className?: string;
  thresholds?: ScoreThresholds;
};

export function ScoreRing({
  score,
  ariaLabel,
  className,
  thresholds,
}: ScoreRingProps) {
  const formatter = useFormatter();
  const hasScore = typeof score === "number" && Number.isFinite(score);
  const normalizedScore = hasScore ? Math.max(0, Math.min(1, score)) : null;
  const display =
    normalizedScore !== null
      ? formatter.number(normalizedScore, {
          style: "percent",
          maximumFractionDigits: 0,
        })
      : EMPTY_VALUE;

  return (
    <span
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex size-12 shrink-0 items-center justify-center",
        ragIndicatorClass(normalizedScore, thresholds),
        className,
      )}
    >
      <svg
        viewBox="0 0 48 48"
        className="size-full"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          cx="24"
          cy="24"
          r={RADIUS}
          fill="none"
          stroke="var(--border)"
          strokeWidth="4"
        />
        {normalizedScore !== null && normalizedScore > 0 ? (
          <circle
            cx="24"
            cy="24"
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={scoreRingDashOffset(normalizedScore, RADIUS)}
            transform="rotate(-90 24 24)"
          />
        ) : null}
      </svg>
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums",
          ragTextClass(normalizedScore, thresholds),
        )}
      >
        {display}
      </span>
    </span>
  );
}
