import { cn } from "@/lib/utils";

export type ProgressBarTone =
  "accent" | "success" | "warning" | "danger" | "muted" | "info";

const TONE_CLASSES: Record<ProgressBarTone, string> = {
  accent: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  muted: "bg-muted-foreground/40",
  info: "bg-info",
};

type ProgressBarProps = {
  value: number;
  tone?: ProgressBarTone;
  label?: string;
  className?: string;
  trackClassName?: string;
};

export function ProgressBar({
  value,
  tone = "accent",
  label,
  className,
  trackClassName,
}: ProgressBarProps) {
  const clampedValue = Math.min(100, Math.max(0, value));
  const roundedValue = Math.round(clampedValue);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={roundedValue}
      className={cn("bg-muted h-2 w-full rounded-full", trackClassName)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-all",
          TONE_CLASSES[tone],
          className,
        )}
        style={{ width: `${roundedValue}%` }}
      />
    </div>
  );
}

export type StackedProgressSegment = {
  key: string;
  value: number;
  className: string;
};

type StackedProgressBarProps = {
  segments: StackedProgressSegment[];
  label: string;
  className?: string;
};

export function StackedProgressBar({
  segments,
  label,
  className,
}: StackedProgressBarProps) {
  const positiveSegments = segments.filter((segment) => segment.value > 0);
  const total = positiveSegments.reduce(
    (sum, segment) => sum + segment.value,
    0,
  );
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "bg-muted flex h-2 w-full overflow-hidden rounded-full",
        className,
      )}
    >
      {total > 0
        ? positiveSegments.map((segment) => (
            <div
              key={segment.key}
              className={cn("h-full transition-all", segment.className)}
              style={{ width: `${(segment.value / total) * 100}%` }}
            />
          ))
        : null}
    </div>
  );
}
