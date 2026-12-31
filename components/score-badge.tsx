import {
  cn,
  EMPTY_VALUE,
  ragTintClass,
  type ScoreThresholds,
} from "@/lib/utils";

type ScoreBadgeProps = {
  score: number | null | undefined;
  size?: "sm" | "default" | "lg";
  thresholds?: ScoreThresholds;
};

const SIZE_CLASSES = {
  sm: "text-xs px-1.5 py-0.5",
  default: "text-sm px-2 py-0.5",
  lg: "text-lg font-semibold px-2.5 py-1",
};

export function ScoreBadge({
  score,
  size = "default",
  thresholds,
}: ScoreBadgeProps) {
  const display =
    typeof score === "number" && Number.isFinite(score)
      ? `${Math.round(score * 100)}%`
      : EMPTY_VALUE;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border font-semibold tabular-nums",
        ragTintClass(score, thresholds),
        SIZE_CLASSES[size],
      )}
    >
      {display}
    </span>
  );
}
