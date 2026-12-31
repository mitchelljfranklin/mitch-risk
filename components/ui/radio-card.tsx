"use client";

import { useId } from "react";
import { CheckCircle2, ShieldCheck, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type RadioCardProps<Value extends string> = {
  name: string;
  value: Value;
  checked: boolean;
  onSelect: (value: Value) => void;
  title: string;
  description: string;
  note?: string;
  icon?: LucideIcon;
  selectedIndicator?: "check" | "badge";
  selectedLabel?: string;
  radioClassName?: string;
  className?: string;
};

export function RadioCard<Value extends string>({
  name,
  value,
  checked,
  onSelect,
  title,
  description,
  note,
  icon: Icon,
  selectedIndicator = "check",
  selectedLabel,
  radioClassName = "accent-primary size-4",
  className,
}: RadioCardProps<Value>) {
  const titleId = useId();
  const descriptionId = useId();
  const noteId = useId();
  const describedBy = [descriptionId, note ? noteId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <label
      className={cn(
        "focus-within:ring-ring/50 flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors focus-within:ring-2",
        checked
          ? "border-primary bg-primary/5"
          : "border-border/60 hover:bg-muted/40",
        className,
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="radio"
            name={name}
            value={value}
            checked={checked}
            onChange={() => onSelect(value)}
            aria-labelledby={titleId}
            aria-describedby={describedBy}
            className={radioClassName}
          />
          {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
          <span id={titleId} className={cn(checked && "text-primary-text")}>
            {title}
          </span>
        </span>
        {checked && selectedIndicator === "check" ? (
          <CheckCircle2
            className="text-primary-text size-4"
            aria-hidden="true"
          />
        ) : null}
        {checked && selectedIndicator === "badge" && selectedLabel ? (
          <Badge variant="secondary" className="gap-1 text-xs">
            <CheckCircle2 aria-hidden="true" className="size-3" />
            {selectedLabel}
          </Badge>
        ) : null}
      </span>
      <span id={descriptionId} className="text-muted-foreground text-xs">
        {description}
      </span>
      {note ? (
        <span
          id={noteId}
          className="text-muted-foreground flex items-start gap-1.5 text-xs"
        >
          <ShieldCheck
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          {note}
        </span>
      ) : null}
    </label>
  );
}
