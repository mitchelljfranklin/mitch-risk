import type { ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import { type DashboardCoverage } from "@/lib/db/dashboard-overview";

export type CoverageFreshnessLabels = {
  title: string;
  description: string;
  assessed: string;
  stale: string;
  neverAssessed: string;
  mapped: string;
  mappedHint: string;
  empty: string;
  ofTotal: (covered: number, total: number) => string;
  rowLabel: (label: string, covered: number, total: number) => string;
};

export function CoverageFreshnessCard({
  coverage,
  labels,
  actions,
}: {
  coverage: DashboardCoverage;
  labels: CoverageFreshnessLabels;
  actions?: ReactNode;
}) {
  const totalVendors = coverage.totalVendors;
  const freshnessRows = [
    {
      key: "assessed",
      label: labels.assessed,
      count: coverage.assessedInLast12Months,
      tone: "rag-green" as const,
    },
    {
      key: "stale",
      label: labels.stale,
      count: coverage.notAssessedInLast12Months,
      tone: "rag-amber" as const,
    },
    {
      key: "neverAssessed",
      label: labels.neverAssessed,
      count: coverage.neverAssessed,
      tone: "rag-red" as const,
    },
  ];

  return (
    <SectionCard
      title={labels.title}
      description={labels.description}
      actions={actions}
    >
      {totalVendors === 0 ? (
        <EmptyState compact icon="frameworks" title={labels.empty} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            {freshnessRows.map((row) => {
              const ratio = totalVendors > 0 ? row.count / totalVendors : 0;
              return (
                <div key={row.key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium">{row.label}</span>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {labels.ofTotal(row.count, totalVendors)}
                    </span>
                  </div>
                  <ProgressBar
                    value={Math.round(ratio * 100)}
                    tone={row.tone}
                    label={labels.rowLabel(row.label, row.count, totalVendors)}
                  />
                </div>
              );
            })}
          </div>
          <div className="border-border/60 flex flex-col gap-1 border-t pt-3">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">{labels.mapped}</span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {labels.ofTotal(coverage.mappedToFramework, totalVendors)}
              </span>
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {labels.mappedHint}
            </p>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
