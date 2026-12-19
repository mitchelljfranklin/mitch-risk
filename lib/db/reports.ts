import { prisma } from "@/lib/prisma";
import {
  aggregateFrameworkPortfolioCompliance,
  type FrameworkPortfolioSummary,
} from "@/lib/framework-portfolio";
import { selectLatestAssessmentPerVendor } from "@/lib/latest-assessment";
import {
  getAllMappedControlIds,
  listAllFrameworks,
  listControlsForGapAnalysis,
} from "@/lib/db/frameworks";
import {
  getAssessmentProgressByIds,
  listAssessmentsForExport,
} from "@/lib/db/assessments";
import { listUpcomingKeyDates, type UpcomingKeyDate } from "@/lib/db/dashboard";

export type FrameworkPortfolioReportData = {
  totalVendorCount: number;
  assessedVendorCount: number;
  frameworks: FrameworkPortfolioSummary[];
};

export async function getFrameworkPortfolioReportData(): Promise<FrameworkPortfolioReportData> {
  const [frameworks, controls, mappedControlIds, totalVendorCount] =
    await Promise.all([
      listAllFrameworks(),
      listControlsForGapAnalysis(),
      getAllMappedControlIds(),
      prisma.vendor.count(),
    ]);

  const historicalAssessments = await prisma.assessment.findMany({
    where: { status: { notIn: ["DRAFT", "SENT", "IN_PROGRESS"] } },
    select: {
      id: true,
      vendorId: true,
      createdAt: true,
      submittedAt: true,
      completedAt: true,
    },
  });
  const latestCandidates = selectLatestAssessmentPerVendor(
    historicalAssessments,
  );
  const latestIds = latestCandidates.map((assessment) => assessment.id);
  const latestAssessments =
    latestIds.length === 0
      ? []
      : await prisma.assessment.findMany({
          where: { id: { in: latestIds } },
          select: {
            id: true,
            vendorId: true,
            questions: {
              select: {
                controlIds: true,
                response: {
                  select: { isCompliant: true, isNotApplicable: true },
                },
              },
            },
          },
        });
  const summaries = aggregateFrameworkPortfolioCompliance(
    frameworks.map((framework) => ({
      id: framework.id,
      name: framework.name,
      version: framework.version,
    })),
    controls,
    mappedControlIds,
    latestAssessments,
  );

  const assessedVendorIds = new Set(
    latestAssessments
      .filter((assessment) =>
        assessment.questions.some(
          (question) =>
            question.response !== null &&
            (question.response.isNotApplicable ||
              question.response.isCompliant !== null),
        ),
      )
      .map((assessment) => assessment.vendorId),
  );

  return {
    totalVendorCount,
    assessedVendorCount: assessedVendorIds.size,
    frameworks: summaries,
  };
}

export async function getObligationsReportData(options: {
  includeReassessments: boolean;
  withinDays?: number;
  now?: Date;
}): Promise<{
  certifications: UpcomingKeyDate[];
  contracts: UpcomingKeyDate[];
  reassessments: UpcomingKeyDate[];
}> {
  const items = await listUpcomingKeyDates(
    options.withinDays ?? 60,
    null,
    options.includeReassessments ? undefined : ["Certification", "Contract"],
    options.now,
  );
  return {
    certifications: items.filter((item) => item.type === "Certification"),
    contracts: items.filter((item) => item.type === "Contract"),
    reassessments: items.filter((item) => item.type === "Reassessment"),
  };
}

export type AssessmentOperationRow = {
  id: string;
  title: string;
  vendorName: string;
  reviewerName: string | null;
  status: string;
  score: number | null;
  dueDate: Date | null;
  sentAt: Date | null;
  submittedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  progressPercent: number | null;
};

export type AssessmentOperationsReportData = {
  statusCounts: Record<string, number>;
  totalAssessments: number;
  assessments: AssessmentOperationRow[];
};

export async function getAssessmentOperationsReportData(): Promise<AssessmentOperationsReportData> {
  const [assessments, statusGroups] = await Promise.all([
    listAssessmentsForExport(),
    prisma.assessment.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const statusCounts: Record<string, number> = {
    DRAFT: 0,
    SENT: 0,
    IN_PROGRESS: 0,
    SUBMITTED: 0,
    UNDER_REVIEW: 0,
    COMPLETED: 0,
  };
  for (const group of statusGroups) {
    statusCounts[group.status] = group._count._all;
  }

  const activeIds = assessments
    .filter((assessment) =>
      ["SENT", "IN_PROGRESS", "SUBMITTED", "UNDER_REVIEW"].includes(
        assessment.status,
      ),
    )
    .map((assessment) => assessment.id);
  const progress = await getAssessmentProgressByIds(activeIds);

  const rows: AssessmentOperationRow[] = assessments.map((assessment) => ({
    id: assessment.id,
    title: assessment.title,
    vendorName: assessment.vendor.name,
    reviewerName: assessment.reviewer?.name ?? null,
    status: assessment.status,
    score: assessment.score,
    dueDate: assessment.dueDate,
    sentAt: assessment.sentAt,
    submittedAt: assessment.submittedAt,
    completedAt: assessment.completedAt,
    createdAt: assessment.createdAt,
    progressPercent:
      progress.get(assessment.id)?.percent ??
      (assessment.status === "COMPLETED" ? 100 : null),
  }));

  const totalAssessments = Object.values(statusCounts).reduce(
    (sum, count) => sum + count,
    0,
  );

  return {
    statusCounts,
    totalAssessments,
    assessments: rows,
  };
}
