import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type FilterFieldProps = {
  label: string;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
};

export function FilterField({
  label,
  htmlFor,
  className,
  children,
}: FilterFieldProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <Label
        htmlFor={htmlFor}
        className="font-subtext text-muted-foreground text-sm font-medium"
      >
        {label}
      </Label>
      {children}
    </div>
  );
}
