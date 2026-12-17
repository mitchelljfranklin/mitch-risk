import { Text, renderToBuffer } from "@react-pdf/renderer";

import { formatPercent } from "@/lib/utils";
import { type AssessmentOperationRow } from "@/lib/db/reports";
import { type PdfFontFamily } from "@/lib/pdf/fonts";
import { type PdfTranslate } from "@/lib/pdf-i18n";
import { PDF_COLORS } from "@/lib/pdf/theme";
import {
  ReportBreakdownRow,
  ReportDocument,
  ReportFooter,
  ReportHeader,
  ReportNotes,
  ReportPage,
  ReportSection,
  ReportStatGrid,
  ReportTable,
  ensurePdfFontsRegistered,
  percentOf,
  scoreColor,
  translateStatus,
} from "@/lib/pdf/report-kit";
import { createPdfRuntime, summarizeGeneratedDate } from "@/lib/pdf/runtime";

const DAY_MS = 24 * 60 * 60 * 1000;
const STATUS_KEYS = [
  "DRAFT",
  "SENT",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
  "COMPLETED",
] as const;
const STATUS_COLORS: Record<string, string> = {
  DRAFT: PDF_COLORS.mutedBar,
  SENT: PDF_COLORS.warning,
  IN_PROGRESS: PDF_COLORS.primary,
  SUBMITTED: PDF_COLORS.info,
  UNDER_REVIEW: PDF_COLORS.muted,
  COMPLETED: PDF_COLORS.success,
};

type OperationsReportData = {
  organizationName: string;
  generatedLabel: string;
  generatedDate: Date;
  statusCounts: Record<string, number>;
  totalAssessments: number;
  assessments: AssessmentOperationRow[];
  thresholds: { green: number; amber: number };
};

type RowMode = "overdue" | "awaiting" | "review" | "completed";

function AssessmentRowsTable({
  rows,
  mode,
  translations,
  formatDate,
  generatedDate,
  thresholds,
}: {
  rows: AssessmentOperationRow[];
  mode: RowMode;
  translations: PdfTranslate;
  formatDate: (value: Date) => string;
  generatedDate: Date;
  thresholds: { green: number; amber: number };
}) {
  const none = translations("common.none");
  let fourthHeader = translations("evidencePack.completedDate");
  let fifthHeader = translations("portfolio.score");
  if (mode === "overdue") {
    fourthHeader = translations("operationsReport.daysOverdue");
    fifthHeader = translations("operationsReport.dueDate");
  } else if (mode === "awaiting") {
    fourthHeader = translations("operationsReport.progress");
    fifthHeader = translations("operationsReport.dueDate");
  } else if (mode === "review") {
    fourthHeader = translations("evidencePack.submittedDate");
    fifthHeader = translations("evidencePack.reviewer");
  }

  return (
    <ReportTable
      columns={[
        {
          key: "vendor",
          header: translations("portfolio.vendor"),
          width: "24%",
          render: (row: AssessmentOperationRow) => (
            <Text style={{ fontSize: 8.5 }}>{row.vendorName}</Text>
          ),
        },
        {
          key: "assessment",
          header: translations("portfolio.assessment"),
          width: "32%",
          render: (row: AssessmentOperationRow) => (
            <Text style={{ fontSize: 8.5 }}>{row.title}</Text>
          ),
        },
        {
          key: "status",
          header: translations("framework.status"),
          width: "14%",
          render: (row: AssessmentOperationRow) => (
            <Text style={{ fontSize: 8.5 }}>
              {translateStatus(translations, row.status)}
            </Text>
          ),
        },
        {
          key: "fourth",
          header: fourthHeader,
          width: "15%",
          render: (row: AssessmentOperationRow) => {
            if (mode === "overdue") {
              return (
                <Text
                  style={{ fontSize: 8.5, color: PDF_COLORS.destructiveText }}
                >
                  {row.dueDate
                    ? Math.max(
                        0,
                        Math.floor(
                          (generatedDate.getTime() - row.dueDate.getTime()) /
                            DAY_MS,
                        ),
                      )
                    : none}
                </Text>
              );
            }
            if (mode === "awaiting") {
              return (
                <Text style={{ fontSize: 8.5 }}>
                  {row.progressPercent !== null
                    ? `${row.progressPercent}%`
                    : none}
                </Text>
              );
            }
            if (mode === "review") {
              return (
                <Text style={{ fontSize: 8.5 }}>
                  {row.submittedAt ? formatDate(row.submittedAt) : none}
                </Text>
              );
            }
            return (
              <Text style={{ fontSize: 8.5 }}>
                {row.completedAt ? formatDate(row.completedAt) : none}
              </Text>
            );
          },
        },
        {
          key: "fifth",
          header: fifthHeader,
          width: "15%",
          render: (row: AssessmentOperationRow) => {
            if (mode === "overdue" || mode === "awaiting") {
              return (
                <Text style={{ fontSize: 8.5 }}>
                  {row.dueDate ? formatDate(row.dueDate) : none}
                </Text>
              );
            }
            if (mode === "review") {
              return (
                <Text style={{ fontSize: 8.5 }}>
                  {row.reviewerName ?? none}
                </Text>
              );
            }
            return (
              <Text
                style={{
                  fontSize: 8.5,
                  color: scoreColor(row.score, thresholds),
                }}
              >
                {row.score !== null
                  ? formatPercent(row.score)
                  : translations("common.notScored")}
              </Text>
            );
          },
        },
      ]}
      rows={rows}
      getRowKey={(row) => row.id}
      emptyText={translations("operationsReport.noRows")}
    />
  );
}

function OperationsReportDocument({
  data,
  translations,
  fontFamily,
  direction,
  formatDate,
}: {
  data: OperationsReportData;
  translations: PdfTranslate;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date) => string;
}) {
  const now = data.generatedDate;
  const overdue = data.assessments
    .filter(
      (assessment) =>
        (assessment.status === "SENT" || assessment.status === "IN_PROGRESS") &&
        assessment.dueDate !== null &&
        assessment.dueDate.getTime() < now.getTime(),
    )
    .sort(
      (first, second) =>
        (first.dueDate?.getTime() ?? Infinity) -
        (second.dueDate?.getTime() ?? Infinity),
    );
  const awaiting = data.assessments
    .filter(
      (assessment) =>
        (assessment.status === "SENT" || assessment.status === "IN_PROGRESS") &&
        (assessment.dueDate === null ||
          assessment.dueDate.getTime() >= now.getTime()),
    )
    .sort(
      (first, second) =>
        (first.dueDate?.getTime() ?? Infinity) -
        (second.dueDate?.getTime() ?? Infinity),
    );
  const review = data.assessments
    .filter(
      (assessment) =>
        assessment.status === "SUBMITTED" ||
        assessment.status === "UNDER_REVIEW",
    )
    .sort(
      (first, second) =>
        (second.submittedAt?.getTime() ?? 0) -
        (first.submittedAt?.getTime() ?? 0),
    );
  const twelveMonthsAgo = new Date(now);
  twelveMonthsAgo.setUTCFullYear(twelveMonthsAgo.getUTCFullYear() - 1);
  const completed = data.assessments
    .filter(
      (assessment) =>
        assessment.status === "COMPLETED" &&
        assessment.completedAt !== null &&
        assessment.completedAt.getTime() >= twelveMonthsAgo.getTime(),
    )
    .sort(
      (first, second) =>
        (second.completedAt?.getTime() ?? 0) -
        (first.completedAt?.getTime() ?? 0),
    );

  return (
    <ReportDocument
      title={translations("operationsReport.title")}
      organizationName={data.organizationName}
    >
      <ReportPage fontFamily={fontFamily} direction={direction}>
        <ReportHeader
          organizationName={data.organizationName}
          title={translations("operationsReport.title")}
          generatedLabel={data.generatedLabel}
        />
        <ReportStatGrid
          stats={[
            {
              label: translations("operationsReport.totalAssessments"),
              value: data.totalAssessments,
            },
            {
              label: translations("portfolio.overdue"),
              value: overdue.length,
              color:
                overdue.length > 0
                  ? PDF_COLORS.destructiveText
                  : PDF_COLORS.foreground,
            },
            {
              label: translateStatus(translations, "SENT"),
              value: data.statusCounts.SENT ?? 0,
            },
            {
              label: translateStatus(translations, "IN_PROGRESS"),
              value: data.statusCounts.IN_PROGRESS ?? 0,
            },
            {
              label: translations("operationsReport.underReview"),
              value:
                (data.statusCounts.SUBMITTED ?? 0) +
                (data.statusCounts.UNDER_REVIEW ?? 0),
            },
            {
              label: translations("operationsReport.completedLast12Months"),
              value: completed.length,
            },
          ]}
        />

        <ReportSection title={translations("operationsReport.statusBreakdown")}>
          {data.totalAssessments === 0 ? (
            <Text style={{ fontSize: 9, color: PDF_COLORS.muted }}>
              {translations("operationsReport.noAssessments")}
            </Text>
          ) : (
            STATUS_KEYS.map((statusKey) => {
              const count = data.statusCounts[statusKey] ?? 0;
              return (
                <ReportBreakdownRow
                  key={statusKey}
                  label={translateStatus(translations, statusKey)}
                  value={translations("portfolio.countPercent", {
                    count,
                    percent: percentOf(count, data.totalAssessments),
                  })}
                  ratio={count / data.totalAssessments}
                  color={STATUS_COLORS[statusKey] ?? PDF_COLORS.muted}
                />
              );
            })
          )}
          <Text
            style={{
              fontSize: 8.5,
              color: PDF_COLORS.subtle,
              marginTop: 8,
            }}
          >
            {translations("portfolio.totalAssessments", {
              count: data.totalAssessments,
            })}
          </Text>
        </ReportSection>

        <ReportSection
          title={translations("portfolio.overdueAssessmentsTitle", {
            count: overdue.length,
          })}
        >
          <AssessmentRowsTable
            rows={overdue}
            mode="overdue"
            translations={translations}
            formatDate={formatDate}
            generatedDate={now}
            thresholds={data.thresholds}
          />
        </ReportSection>

        <ReportSection
          title={translations("operationsReport.awaitingVendorTitle", {
            count: awaiting.length,
          })}
        >
          <AssessmentRowsTable
            rows={awaiting}
            mode="awaiting"
            translations={translations}
            formatDate={formatDate}
            generatedDate={now}
            thresholds={data.thresholds}
          />
        </ReportSection>

        <ReportSection
          title={translations("operationsReport.awaitingReviewTitle", {
            count: review.length,
          })}
        >
          <AssessmentRowsTable
            rows={review}
            mode="review"
            translations={translations}
            formatDate={formatDate}
            generatedDate={now}
            thresholds={data.thresholds}
          />
        </ReportSection>

        <ReportSection
          title={translations("operationsReport.completedTitle", {
            count: completed.length,
          })}
        >
          <AssessmentRowsTable
            rows={completed}
            mode="completed"
            translations={translations}
            formatDate={formatDate}
            generatedDate={now}
            thresholds={data.thresholds}
          />
        </ReportSection>

        <ReportNotes
          translations={translations}
          notes={[
            {
              key: "operations",
              text: translations("operationsReport.noteOperations"),
            },
            {
              key: "snapshot",
              text: translations("portfolio.noteSnapshot", {
                orgName: data.organizationName,
                date: formatDate(data.generatedDate),
              }),
            },
          ]}
        />
        <ReportFooter
          organizationName={data.organizationName}
          translations={translations}
        />
      </ReportPage>
    </ReportDocument>
  );
}

export async function generateAssessmentOperationsReportPdf(): Promise<Buffer> {
  const runtime = await createPdfRuntime();
  const { getAssessmentOperationsReportData } =
    await import("@/lib/db/reports");
  const { getOrganizationSettings, getScoringSettings } =
    await import("@/lib/settings");

  const [reportData, organization, scoring] = await Promise.all([
    getAssessmentOperationsReportData(),
    getOrganizationSettings(),
    getScoringSettings(),
  ]);
  const generatedDate = new Date();
  const data: OperationsReportData = {
    organizationName: organization.name,
    generatedLabel: summarizeGeneratedDate(runtime, generatedDate),
    generatedDate,
    statusCounts: reportData.statusCounts,
    totalAssessments: reportData.totalAssessments,
    assessments: reportData.assessments,
    thresholds: {
      green: scoring.ragThresholds.green,
      amber: scoring.ragThresholds.amber,
    },
  };

  ensurePdfFontsRegistered();
  return renderToBuffer(
    <OperationsReportDocument
      data={data}
      translations={runtime.translations}
      fontFamily={runtime.fontFamily}
      direction={runtime.direction}
      formatDate={(value) => runtime.formatDate(value)}
    />,
  );
}
