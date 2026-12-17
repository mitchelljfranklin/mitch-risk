import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
      <div className="flex flex-col gap-1">
        <Label htmlFor={leftName}>{leftLabel}</Label>
        <Select name={leftName} defaultValue={leftValue}>
          <SelectTrigger id={leftName} className="w-56">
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
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={rightName}>{rightLabel}</Label>
        <Select name={rightName} defaultValue={rightValue}>
          <SelectTrigger id={rightName} className="w-56">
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
      </div>
      <Button type="submit" size="sm" className="mb-px">
        {submitLabel}
      </Button>
    </form>
  );
}
