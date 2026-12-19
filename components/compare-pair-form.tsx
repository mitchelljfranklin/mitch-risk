"use client";

import { FormField } from "@/components/ui/form-field";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type CompareOption = { value: string; label: string };

export function ComparePairForm({
  leftName,
  rightName,
  leftLabel,
  rightLabel,
  leftOptions,
  rightOptions,
  leftValue,
  rightValue,
  placeholder,
  submitLabel,
}: {
  leftName: string;
  rightName: string;
  leftLabel: string;
  rightLabel: string;
  leftOptions: CompareOption[];
  rightOptions: CompareOption[];
  leftValue?: string;
  rightValue?: string;
  placeholder: string;
  submitLabel: string;
}) {
  return (
    <form className="flex flex-wrap items-end gap-3">
      <FormField label={leftLabel} htmlFor={leftName}>
        {(controlProps) => (
          <Select name={leftName} defaultValue={leftValue}>
            <SelectTrigger id={controlProps.id} className="w-56 max-w-full">
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {leftOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField label={rightLabel} htmlFor={rightName}>
        {(controlProps) => (
          <Select name={rightName} defaultValue={rightValue}>
            <SelectTrigger id={controlProps.id} className="w-56 max-w-full">
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {rightOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <Button type="submit" size="sm" className="mb-px">
        {submitLabel}
      </Button>
    </form>
  );
}
