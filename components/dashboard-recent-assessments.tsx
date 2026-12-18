import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import { ProgressBar } from "@/components/progress-bar";
import { ScoreBadge } from "@/components/score-badge";
import { SectionCard } from "@/components/section-card";
import { type ScoreThresholds } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type DashboardRecentAssessment } from "@/lib/db/dashboard-overview";

type RecentAssessmentsCardProps = {
  assessments: DashboardRecentAssessment[];
  thresholds: ScoreThresholds;
  className?: string;
};

function progressTone(status: DashboardRecentAssessment["status"]) {
  if (status === "COMPLETED") {
    return "success" as const;
  }
  if (status === "DRAFT") {
    return "muted" as const;
  }
  if (status === "SENT") {
    return "warning" as const;
  }
  if (status === "SUBMITTED" || status === "UNDER_REVIEW") {
    return "info" as const;
  }
  return "accent" as const;
}

export async function RecentAssessmentsCard({
  assessments,
  thresholds,
  className,
}: RecentAssessmentsCardProps) {
  const translations = await getTranslations(
    "Dashboard.overview.recentAssessments",
  );

  return (
    <SectionCard
      className={className}
      title={translations("title")}
      actions={
        <Link
          href="/assessments"
          aria-label={translations("viewAllAria")}
          className="text-muted-foreground hover:text-primary-text text-xs font-normal"
        >
          {translations("viewAll")}
        </Link>
      }
      flush
    >
      {assessments.length === 0 ? (
        <p className="text-muted-foreground p-6 text-sm">
          {translations("empty")}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{translations("vendor")}</TableHead>
              <TableHead className="hidden md:table-cell">
                {translations("template")}
              </TableHead>
              <TableHead>{translations("status")}</TableHead>
              <TableHead>{translations("progress")}</TableHead>
              <TableHead className="text-end">
                {translations("score")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {assessments.map((assessment, index) => {
              const templateLabel = assessment.templateName ?? assessment.title;
              return (
                <TableRow
                  key={assessment.id}
                  className={index >= 5 ? "hidden xl:table-row" : undefined}
                >
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      <Link
                        href={`/vendors/${assessment.vendorId}`}
                        className="hover:text-primary-text font-medium hover:underline"
                      >
                        {assessment.vendorName}
                      </Link>
                      <Link
                        href={`/assessments/${assessment.id}`}
                        title={assessment.title}
                        className="hover:text-primary-text text-muted-foreground max-w-48 truncate text-xs hover:underline md:hidden"
                      >
                        {templateLabel}
                        {assessment.templateVersion !== null
                          ? ` ${translations("version", {
                              version: assessment.templateVersion,
                            })}`
                          : ""}
                      </Link>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Link
                      href={`/assessments/${assessment.id}`}
                      title={assessment.title}
                      className="hover:text-primary-text inline-flex items-center gap-1 hover:underline"
                    >
                      <span className="max-w-48 truncate">{templateLabel}</span>
                      {assessment.templateVersion !== null ? (
                        <span className="text-muted-foreground text-xs">
                          {translations("version", {
                            version: assessment.templateVersion,
                          })}
                        </span>
                      ) : null}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <AssessmentStatusBadge status={assessment.status} />
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-28 items-center gap-2">
                      <ProgressBar
                        value={assessment.progressPercent}
                        tone={progressTone(assessment.status)}
                        label={translations("progressLabel", {
                          vendor: assessment.vendorName,
                        })}
                      />
                      <span className="text-muted-foreground w-9 shrink-0 text-end text-xs tabular-nums">
                        {assessment.progressPercent}%
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-end">
                    <ScoreBadge
                      score={assessment.score}
                      thresholds={thresholds}
                      size="sm"
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}
