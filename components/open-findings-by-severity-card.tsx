import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BarBreakdown } from "@/components/bar-breakdown";
import { EmptyState } from "@/components/empty-state";
import { SectionCard } from "@/components/section-card";
import { type ProgressBarTone } from "@/components/progress-bar";

const SEVERITY_ROWS: {
  key: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  tone: ProgressBarTone;
}[] = [
  { key: "CRITICAL", tone: "rag-red" },
  { key: "HIGH", tone: "rag-amber" },
  { key: "MEDIUM", tone: "rag-blue" },
  { key: "LOW", tone: "rag-green" },
];

export async function OpenFindingsBySeverityCard({
  findingsBySeverity,
}: {
  findingsBySeverity: Record<"CRITICAL" | "HIGH" | "MEDIUM" | "LOW", number>;
}) {
  const translations = await getTranslations("Dashboard.charts");
  const findingTranslations = await getTranslations(
    "Dashboard.overview.openFindings",
  );
  const totalOpen = SEVERITY_ROWS.reduce(
    (sum, row) => sum + findingsBySeverity[row.key],
    0,
  );
  const items = SEVERITY_ROWS.map((row) => {
    const count = findingsBySeverity[row.key];
    const label = translations(`severity.${row.key}`);
    return {
      key: row.key,
      label,
      count,
      value: totalOpen > 0 ? (count / totalOpen) * 100 : 0,
      tone: row.tone,
      accessibleLabel: findingTranslations("severityLabel", {
        severity: label,
        count,
      }),
      href: `/risk-register?status=OPEN&severity=${row.key}`,
    };
  });

  return (
    <SectionCard
      title={translations("openFindingsBySeverity")}
      actions={
        <Link
          href="/risk-register?status=OPEN"
          aria-label={findingTranslations("openLinkAria")}
          className="text-muted-foreground hover:text-primary-text text-xs font-normal"
        >
          {findingTranslations("openLink")}
        </Link>
      }
    >
      {totalOpen === 0 ? (
        <EmptyState
          compact
          icon="findings"
          title={findingTranslations("empty")}
        />
      ) : (
        <BarBreakdown items={items} />
      )}
    </SectionCard>
  );
}
