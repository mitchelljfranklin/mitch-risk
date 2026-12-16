import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { type RiskWeight } from "../prisma/generated/prisma/client";

import { BarBreakdown } from "@/components/bar-breakdown";
import { SectionCard } from "@/components/section-card";

type OpenFindingsCardProps = {
  findingsBySeverity: Record<RiskWeight, number>;
};

const SEVERITY_ROWS: {
  severity: RiskWeight;
  tone: "danger" | "warning" | "info" | "success";
}[] = [
  { severity: "CRITICAL", tone: "danger" },
  { severity: "HIGH", tone: "warning" },
  { severity: "MEDIUM", tone: "info" },
  { severity: "LOW", tone: "success" },
];

export async function OpenFindingsCard({
  findingsBySeverity,
}: OpenFindingsCardProps) {
  const translations = await getTranslations("Dashboard.overview.openFindings");
  const severityTranslations = await getTranslations(
    "Dashboard.charts.severity",
  );
  const totalOpen = SEVERITY_ROWS.reduce(
    (sum, row) => sum + findingsBySeverity[row.severity],
    0,
  );
  const items = SEVERITY_ROWS.map((row) => {
    const count = findingsBySeverity[row.severity];
    const severityLabel = severityTranslations(row.severity);
    return {
      key: row.severity,
      label: severityLabel,
      count,
      value: totalOpen > 0 ? (count / totalOpen) * 100 : 0,
      tone: row.tone,
      accessibleLabel: translations("severityLabel", {
        severity: severityLabel,
        count,
      }),
    };
  });

  return (
    <SectionCard
      title={translations("title")}
      actions={
        <Link
          href="/risk-register?status=OPEN"
          aria-label={translations("openLinkAria")}
          className="text-muted-foreground hover:text-primary-text text-xs font-normal"
        >
          {translations("openLink")}
        </Link>
      }
    >
      {totalOpen === 0 ? (
        <p className="text-muted-foreground text-sm">{translations("empty")}</p>
      ) : (
        <BarBreakdown items={items} />
      )}
    </SectionCard>
  );
}
