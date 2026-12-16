import { getTranslations } from "next-intl/server";

import { SectionCard } from "@/components/section-card";
import { type DashboardCoverage } from "@/lib/db/dashboard-overview";

type CoverageCardProps = {
  coverage: DashboardCoverage;
};

export async function CoverageCard({ coverage }: CoverageCardProps) {
  const translations = await getTranslations("Dashboard.overview.coverage");
  const rows = [
    {
      key: "assessed",
      label: translations("assessed"),
      value: translations("ofTotal", {
        covered: coverage.assessedInLast12Months,
        total: coverage.totalVendors,
      }),
    },
    {
      key: "neverAssessed",
      label: translations("neverAssessed"),
      value: translations("vendorCount", { count: coverage.neverAssessed }),
    },
    {
      key: "mapped",
      label: translations("mapped"),
      value: translations("ofTotal", {
        covered: coverage.mappedToFramework,
        total: coverage.totalVendors,
      }),
    },
  ];

  return (
    <SectionCard title={translations("title")}>
      <dl className="flex flex-col divide-y">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0"
          >
            <dt className="text-muted-foreground text-sm">{row.label}</dt>
            <dd className="font-subtext shrink-0 text-sm font-semibold tabular-nums">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </SectionCard>
  );
}
