import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BarBreakdown } from "@/components/bar-breakdown";
import { SectionCard } from "@/components/section-card";
import { type DashboardCoverage } from "@/lib/db/dashboard-overview";

type PortfolioCoverageCardProps = {
  coverage: DashboardCoverage;
};

export async function PortfolioCoverageCard({
  coverage,
}: PortfolioCoverageCardProps) {
  const translations = await getTranslations("PortfolioOverview.coverage");
  const totalVendors = coverage.totalVendors;
  const rows = [
    {
      key: "assessed",
      label: translations("assessed"),
      count: coverage.assessedInLast12Months,
      tone: "success" as const,
    },
    {
      key: "stale",
      label: translations("stale"),
      count: coverage.notAssessedInLast12Months,
      tone: "warning" as const,
    },
    {
      key: "neverAssessed",
      label: translations("neverAssessed"),
      count: coverage.neverAssessed,
      tone: "danger" as const,
    },
    {
      key: "mapped",
      label: translations("mapped"),
      count: coverage.mappedToFramework,
      tone: "info" as const,
    },
  ];
  const items = rows.map((row) => ({
    key: row.key,
    label: row.label,
    count: row.count,
    displayValue: translations("ofTotal", {
      covered: row.count,
      total: totalVendors,
    }),
    value: totalVendors > 0 ? (row.count / totalVendors) * 100 : 0,
    tone: row.tone,
    accessibleLabel: translations("rowLabel", {
      label: row.label,
      covered: row.count,
      total: totalVendors,
    }),
  }));

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
      actions={
        <Link
          href="/vendors"
          className="text-muted-foreground hover:text-primary-text text-xs font-normal"
        >
          {translations("viewVendors")}
        </Link>
      }
    >
      {totalVendors === 0 ? (
        <p className="text-muted-foreground text-sm">{translations("empty")}</p>
      ) : (
        <BarBreakdown items={items} />
      )}
    </SectionCard>
  );
}
