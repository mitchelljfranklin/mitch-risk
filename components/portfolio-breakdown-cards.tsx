import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AlertTriangle } from "lucide-react";

import { BarBreakdown, StackedBarBreakdown } from "@/components/bar-breakdown";
import { EmptyState } from "@/components/empty-state";
import { SectionCard } from "@/components/section-card";
import { type ProgressBarTone } from "@/components/progress-bar";
import { ASSESSMENT_STATUS_TONES } from "@/lib/schemas/assessment";

const GREEN_FILL = "var(--rag-green)";
const AMBER_FILL = "var(--rag-amber)";
const RED_FILL = "var(--rag-red)";
const UNSCORED_FILL = "var(--rag-unscored)";

const STATUS_ROWS: {
  key: keyof typeof ASSESSMENT_STATUS_TONES;
  tone: ProgressBarTone;
}[] = [
  "DRAFT",
  "SENT",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
  "COMPLETED",
].map((key) => ({
  key: key as keyof typeof ASSESSMENT_STATUS_TONES,
  tone: ASSESSMENT_STATUS_TONES[key as keyof typeof ASSESSMENT_STATUS_TONES],
}));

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
        <EmptyState
          compact
          icon="assessments"
          title={translations("noAssessments")}
        />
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
        <EmptyState
          compact
          icon="vendors"
          title={dashboardTranslations("emptyReadOnly")}
        />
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
