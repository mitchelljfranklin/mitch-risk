import { cn } from "@/lib/utils";

type ProgressBarTone =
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
};

export function ProgressBar({
  value,
  tone = "accent",
  label,
  className,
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
      className="bg-muted h-2 w-full rounded-full"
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
