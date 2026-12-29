import Link from "next/link";
import { ClipboardPenLine, Plus } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ScoreBadge } from "@/components/score-badge";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { findInternalVendor } from "@/lib/db/vendors";
import { prisma } from "@/lib/prisma";
import { getScoringSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("SelfAssessment");
  return { title: translations("metaTitle") };
}

export default async function SelfAssessmentPage() {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_CREATE);
  const translations = await getTranslations("SelfAssessment");
  const dateFormatter = await getFormatter();
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );
  const canStart = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_EDIT,
  );
  const scoringSettings = await getScoringSettings();

  const internalVendor = canViewAssessments ? await findInternalVendor() : null;
  const assessments =
    canViewAssessments && internalVendor
      ? await prisma.assessment.findMany({
          where: { vendorId: internalVendor.id },
          orderBy: { createdAt: "desc" },
          include: {
            template: { select: { name: true, version: true } },
          },
          take: 50,
        })
      : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ClipboardPenLine}
        title={translations("title")}
        description={translations("subtitle")}
        actions={
          canStart ? (
            <Button asChild size="sm">
              <Link href="/self-assessment/new">
                <Plus aria-hidden="true" className="size-4" />
                {translations("start")}
              </Link>
            </Button>
          ) : undefined
        }
      />

      {assessments.length === 0 ? (
        <EmptyState
          icon="assessments"
          title={translations("emptyTitle")}
          description={translations("emptyDescription")}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {assessments.map((assessment) => (
            <Link
              key={assessment.id}
              href={`/assessments/${assessment.id}`}
              className="hover:bg-accent/40 flex items-center justify-between gap-4 rounded-lg border p-4 transition-colors"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm font-medium">
                  <span dir="auto">{assessment.title}</span>
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {assessment.template
                    ? `${assessment.template.name} v${assessment.template.version}`
                    : translations("noTemplate")}{" "}
                  ·{" "}
                  {dateFormatter.dateTime(assessment.createdAt, {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <AssessmentStatusBadge status={assessment.status} />
                {assessment.score !== null ? (
                  <ScoreBadge
                    score={assessment.score}
                    thresholds={scoringSettings.ragThresholds}
                    size="sm"
                  />
                ) : null}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
