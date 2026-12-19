import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import {
  ProgressBar,
  StackedProgressBar,
  type ProgressBarTone,
  type StackedProgressSegment,
} from "@/components/progress-bar";
import { cn } from "@/lib/utils";

export type BarBreakdownItem = {
  key: string;
  label: string;
  count: number;
  displayValue?: string;
  value: number;
  tone: ProgressBarTone;
  accessibleLabel: string;
  href?: string;
};

export type StackedBreakdownItem = {
  key: string;
  label: string;
  total: number;
  segments: StackedProgressSegment[];
  accessibleLabel: string;
  href?: string;
};

const ROW_CLASSES =
  "group -mx-2 block rounded-lg px-2 py-1.5 transition-colors";
const INTERACTIVE_ROW_CLASSES =
  "hover:bg-accent/40 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none";

function BreakdownRow({
  href,
  accessibleLabel,
  children,
}: {
  href?: string;
  accessibleLabel?: string;
  children: ReactNode;
}) {
  if (href) {
    return (
      <Link
        href={href}
        aria-label={accessibleLabel}
        className={cn(ROW_CLASSES, INTERACTIVE_ROW_CLASSES)}
      >
        <div aria-hidden="true" className="flex flex-col gap-1.5">
          {children}
        </div>
      </Link>
    );
  }
  return (
    <div className={ROW_CLASSES}>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

function BreakdownHeader({
  label,
  value,
  interactive,
}: {
  label: string;
  value: string | number;
  interactive: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="font-medium">{label}</span>
      <span className="text-muted-foreground font-subtext flex items-center gap-1 text-xs tabular-nums">
        {value}
        {interactive ? (
          <ChevronRight
            aria-hidden="true"
            className="size-3.5 transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
          />
        ) : null}
      </span>
    </div>
  );
}

type BarBreakdownProps = {
  items: BarBreakdownItem[];
  className?: string;
};

export function BarBreakdown({ items, className }: BarBreakdownProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {items.map((item) => (
        <BreakdownRow
          key={item.key}
          href={item.href}
          accessibleLabel={item.href ? item.accessibleLabel : undefined}
        >
          <BreakdownHeader
            label={item.label}
            value={item.displayValue ?? item.count}
            interactive={Boolean(item.href)}
          />
          <ProgressBar
            value={item.value}
            tone={item.tone}
            label={item.accessibleLabel}
          />
        </BreakdownRow>
      ))}
    </div>
  );
}

type StackedBarBreakdownProps = {
  items: StackedBreakdownItem[];
  className?: string;
};

export function StackedBarBreakdown({
  items,
  className,
}: StackedBarBreakdownProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {items.map((item) => (
        <BreakdownRow
          key={item.key}
          href={item.href}
          accessibleLabel={item.href ? item.accessibleLabel : undefined}
        >
          <BreakdownHeader
            label={item.label}
            value={item.total}
            interactive={Boolean(item.href)}
          />
          <StackedProgressBar
            segments={item.segments}
            label={item.accessibleLabel}
          />
        </BreakdownRow>
      ))}
    </div>
  );
}
