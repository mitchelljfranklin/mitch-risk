import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AlertTriangle } from "lucide-react";

import { BarBreakdown, StackedBarBreakdown } from "@/components/bar-breakdown";
import { SectionCard } from "@/components/section-card";
import { type ProgressBarTone } from "@/components/progress-bar";

const GREEN_FILL = "var(--rag-green)";
const AMBER_FILL = "var(--rag-amber)";
const RED_FILL = "var(--rag-red)";
const UNSCORED_FILL = "var(--rag-unscored)";

const SEVERITY_ROWS: {
  key: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  tone: ProgressBarTone;
}[] = [
  { key: "CRITICAL", tone: "danger" },
  { key: "HIGH", tone: "warning" },
  { key: "MEDIUM", tone: "info" },
  { key: "LOW", tone: "success" },
];

const STATUS_ROWS: { key: string; tone: ProgressBarTone }[] = [
  { key: "DRAFT", tone: "muted" },
  { key: "SENT", tone: "warning" },
  { key: "IN_PROGRESS", tone: "accent" },
  { key: "SUBMITTED", tone: "info" },
  { key: "UNDER_REVIEW", tone: "muted" },
  { key: "COMPLETED", tone: "success" },
];

const TIER_KEYS = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

const RAG_SEGMENTS = [
  { key: "green", color: GREEN_FILL, className: "bg-[var(--rag-green)]" },
  { key: "amber", color: AMBER_FILL, className: "bg-[var(--rag-amber)]" },
  { key: "red", color: RED_FILL, className: "bg-[var(--rag-red)]" },
  {
    key: "unscored",
    color: UNSCORED_FILL,
    className: "bg-[var(--rag-unscored)]",
  },
] as const;

type RiskByTierRow = {
  tier: string;
  green: number;
  amber: number;
  red: number;
  unscored: number;
};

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
        <p className="text-muted-foreground text-sm">
          {findingTranslations("empty")}
        </p>
      ) : (
        <BarBreakdown items={items} />
      )}
    </SectionCard>
  );
}

export async function AssessmentStatusCard({
  assessmentStatusCounts,
}: {
  assessmentStatusCounts: Record<string, number>;
}) {
  const translations = await getTranslations("Dashboard.charts");
  const attentionTranslations = await getTranslations("Dashboard.attention");
  const totalAssessments = STATUS_ROWS.reduce(
    (sum, row) => sum + (assessmentStatusCounts[row.key] ?? 0),
    0,
  );
  const overdueCount = assessmentStatusCounts.OVERDUE ?? 0;
  const items = STATUS_ROWS.map((row) => {
    const count = assessmentStatusCounts[row.key] ?? 0;
    const label = translations(`status.${row.key}`);
    return {
      key: row.key,
      label,
      count,
      value: totalAssessments > 0 ? (count / totalAssessments) * 100 : 0,
      tone: row.tone,
      accessibleLabel: translations("breakdownLabel", { label, count }),
      href: `/assessments?status=${row.key}`,
    };
  }).filter((row) => row.count > 0);

  return (
    <SectionCard title={translations("assessmentStatus")}>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {translations("noAssessments")}
        </p>
      ) : (
        <BarBreakdown items={items} />
      )}
      {overdueCount > 0 ? (
        <Link
          href="/assessments?scope=overdue"
          className="bg-destructive/10 text-destructive-text hover:bg-destructive/15 mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors"
        >
          <AlertTriangle aria-hidden="true" className="size-3.5" />
          {attentionTranslations("overdueAssessment", {
            count: overdueCount,
          })}
        </Link>
      ) : null}
    </SectionCard>
  );
}

export async function RiskByTierCard({
  riskByTier,
}: {
  riskByTier: RiskByTierRow[];
}) {
  const translations = await getTranslations("Dashboard.charts");
  const dashboardTranslations = await getTranslations("Dashboard");
  const tierConfig = {
    green: { label: translations("ragShort.green"), color: GREEN_FILL },
    amber: { label: translations("ragShort.amber"), color: AMBER_FILL },
    red: { label: translations("ragShort.red"), color: RED_FILL },
    unscored: {
      label: translations("ragShort.unscored"),
      color: UNSCORED_FILL,
    },
  };
  const items = riskByTier.map((row) => {
    const label = translations.has(`tier.${row.tier}`)
      ? translations(`tier.${row.tier}`)
      : row.tier;
    const total = row.green + row.amber + row.red + row.unscored;
    const segments = RAG_SEGMENTS.map((segment) => ({
      key: segment.key,
      value: row[segment.key],
      className: segment.className,
    }));
    const segmentSummary = RAG_SEGMENTS.map(
      (segment) => `${tierConfig[segment.key].label} ${row[segment.key]}`,
    ).join(", ");
    const isFilterableTier = (TIER_KEYS as readonly string[]).includes(
      row.tier,
    );
    return {
      key: row.tier,
      label,
      total,
      segments,
      accessibleLabel: `${label}: ${segmentSummary}`,
      href: isFilterableTier ? `/vendors?tier=${row.tier}` : undefined,
    };
  });

  return (
    <SectionCard title={translations("riskByTier")}>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {dashboardTranslations("emptyReadOnly")}
        </p>
      ) : (
        <StackedBarBreakdown items={items} />
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-4 text-xs">
        {RAG_SEGMENTS.map((segment) => (
          <span key={segment.key} className="flex items-center gap-1">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: segment.color }}
            />
            {tierConfig[segment.key].label}
          </span>
        ))}
      </div>
    </SectionCard>
  );
}
