"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ViewMode = "comparison" | "radar";

export function FrameworkComplianceView({
  comparison,
  radar,
  labels,
}: {
  comparison: ReactNode;
  radar: ReactNode;
  labels: { comparison: string; radar: string; groupLabel: string };
}) {
  const [view, setView] = useState<ViewMode>("comparison");
  const modes: { value: ViewMode; label: string }[] = [
    { value: "comparison", label: labels.comparison },
    { value: "radar", label: labels.radar },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-label={labels.groupLabel}
        className="bg-muted flex w-fit max-w-full flex-wrap items-center rounded-lg p-1"
      >
        {modes.map((mode) => (
          <Button
            key={mode.value}
            type="button"
            size="sm"
            variant="ghost"
            aria-pressed={view === mode.value}
            onClick={() => setView(mode.value)}
            className={cn(
              "h-7 px-2.5",
              view === mode.value
                ? "bg-card hover:bg-card text-foreground shadow-sm"
                : "text-muted-foreground",
            )}
          >
            {mode.label}
          </Button>
        ))}
      </div>
      <div>{view === "comparison" ? comparison : radar}</div>
    </div>
  );
}
