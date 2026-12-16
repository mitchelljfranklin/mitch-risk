import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { type RiskWeight } from "../prisma/generated/prisma/client";

import { ProgressBar } from "@/components/progress-bar";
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
        <div className="flex flex-col gap-4">
          {SEVERITY_ROWS.map((row) => {
            const count = findingsBySeverity[row.severity];
            const severityLabel = severityTranslations(row.severity);
            const percentage = totalOpen > 0 ? (count / totalOpen) * 100 : 0;
            return (
              <div key={row.severity} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium">{severityLabel}</span>
                  <span className="text-muted-foreground font-subtext text-xs tabular-nums">
                    {count}
                  </span>
                </div>
                <ProgressBar
                  value={percentage}
                  tone={row.tone}
                  label={translations("severityLabel", {
                    severity: severityLabel,
                    count,
                  })}
                />
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}
