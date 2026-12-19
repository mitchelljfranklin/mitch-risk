"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

type AutoSubmitSelectProps = {
  name: string;
  defaultValue?: string;
  options: Option[];
  emptyOptionLabel?: string;
  id?: string;
  className?: string;
  ariaLabel?: string;
};

const ALL_VALUE = "__all__";

export function AutoSubmitSelect({
  name,
  defaultValue = "",
  options,
  emptyOptionLabel,
  id,
  className,
  ariaLabel,
}: AutoSubmitSelectProps) {
  return (
    <>
      <input
        type="hidden"
        id={`${name}-proxy`}
        name={name}
        defaultValue={defaultValue}
      />
      <Select
        defaultValue={
          defaultValue || (emptyOptionLabel ? ALL_VALUE : undefined)
        }
        onValueChange={(value) => {
          const normalizedValue = value === ALL_VALUE ? "" : value;
          const input = document.getElementById(
            `${name}-proxy`,
          ) as HTMLInputElement | null;
          if (input) {
            input.value = normalizedValue;
            input.form?.requestSubmit();
          }
        }}
      >
        <SelectTrigger
          id={id}
          className={cn(
            "[&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:truncate",
            className,
          )}
          aria-label={ariaLabel}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {emptyOptionLabel ? (
            <SelectItem value={ALL_VALUE}>{emptyOptionLabel}</SelectItem>
          ) : null}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
