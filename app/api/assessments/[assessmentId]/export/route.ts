import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { getAssessmentForCsvExport } from "@/lib/db/assessments";
import { ASSESSMENT_STATUS_LABELS } from "@/lib/schemas/assessment";
import {
  FINDING_STATUS_LABELS,
  SEVERITY_LABELS,
} from "@/lib/schemas/assessment";
import { buildContentDisposition } from "@/lib/content-disposition";
import { computeVisibleQuestionIds } from "@/lib/portal";
import { QUESTION_TYPE_LABELS } from "@/lib/schemas/template";
import { CSV_BOM, csvEscape, formatResponseValue } from "@/lib/utils";

const RECURRENCE_LABELS: Record<string, string> = {
  NONE: "None",
  QUARTERLY: "Quarterly",
  ANNUAL: "Annual",
};

const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

function formatDate(value: Date | null): string {
  return value ? value.toISOString().slice(0, 10) : "";
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ assessmentId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequestSafe(request);
    if (auth instanceof Response) return auth;
    if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_VIEW)) {
      return apiError("Forbidden", 403);
    }

    const { assessmentId } = await params;
    const assessment = await getAssessmentForCsvExport(assessmentId);
    if (!assessment) {
      return apiError("Not found", 404);
    }

    function complianceLabel(isCompliant: boolean | null): string {
      if (isCompliant === null) return "Unscored";
      if (isCompliant) return "Yes";
      return "No";
    }

    const rows: string[] = [];
    const scorePercent =
      assessment.score !== null ? Math.round(assessment.score * 100) + "%" : "";
    rows.push(
      [
        `Assessment:,${csvEscape(assessment.title)}`,
        `Vendor:,${csvEscape(assessment.vendor.name)}`,
        `Status:,${csvEscape(
          ASSESSMENT_STATUS_LABELS[assessment.status] ?? assessment.status,
        )}`,
        `Score:,${csvEscape(scorePercent)}`,
        `Due date:,${csvEscape(formatDate(assessment.dueDate))}`,
        `Submitted:,${csvEscape(formatDate(assessment.submittedAt))}`,
        `Completed:,${csvEscape(formatDate(assessment.completedAt))}`,
        `Template:,${csvEscape(
          assessment.template
            ? `${assessment.template.name} v${assessment.template.version}`
            : "",
        )}`,
        `Reviewer:,${csvEscape(assessment.reviewer?.name ?? "")}`,
        `Recurrence:,${csvEscape(
          RECURRENCE_LABELS[assessment.recurrence] ?? assessment.recurrence,
        )}`,
        `Next run:,${csvEscape(formatDate(assessment.nextRunAt))}`,
        "",
      ].join("\n"),
    );

    rows.push(
      [
        "Section",
        "Question",
        "Type",
        "Risk Weight",
        "Required",
        "Answer",
        "N/A",
        "Compliant",
        "Score %",
      ]
        .map((header) => csvEscape(header))
        .join(","),
    );

    const visibleQuestionIds = computeVisibleQuestionIds(
      assessment.questions,
      assessment.questions.flatMap((question) =>
        question.response ? [question.response] : [],
      ),
    );
    for (const question of assessment.questions) {
      if (!visibleQuestionIds.has(question.id)) continue;
      const response = question.response;
      const maxScore = response?.maxScore ?? 0;
      const weightedScore = response?.weightedScore ?? 0;
      const ratio =
        maxScore > 0 ? Math.round((weightedScore / maxScore) * 100) : "";
      const answerDisplay = response?.isNotApplicable
        ? "N/A"
        : formatResponseValue(response?.value);

      rows.push(
        [
          question.sectionTitle,
          question.text,
          QUESTION_TYPE_LABELS[question.type] ?? question.type,
          question.riskWeight,
          question.required ? "Yes" : "No",
          answerDisplay,
          response?.isNotApplicable ? "Yes" : "No",
          complianceLabel(response?.isCompliant ?? null),
          ratio,
        ]
          .map((cell) => csvEscape(cell))
          .join(","),
      );
    }

    rows.push("");

    rows.push(
      [
        "Findings",
        "Severity",
        "Status",
        "Controls",
        "Description",
        "Created",
        "Resolved",
        "Resolved By",
        "Resolution Note",
      ]
        .map((header) => csvEscape(header))
        .join(","),
    );

    const findings = [...assessment.findings].sort((first, second) => {
      const severityDifference =
        (SEVERITY_ORDER[first.severity] ?? 99) -
        (SEVERITY_ORDER[second.severity] ?? 99);
      if (severityDifference !== 0) return severityDifference;
      return second.createdAt.getTime() - first.createdAt.getTime();
    });

    for (const finding of findings) {
      rows.push(
        [
          finding.title,
          SEVERITY_LABELS[finding.severity] ?? finding.severity,
          FINDING_STATUS_LABELS[finding.status] ?? finding.status,
          finding.controlCodes.join("; "),
          finding.description,
          formatDate(finding.createdAt),
          formatDate(finding.resolvedAt),
          finding.resolvedBy?.name ?? "",
          finding.resolutionNote ?? "",
        ]
          .map((cell) => csvEscape(cell))
          .join(","),
      );
    }

    const filename = `${assessment.vendor.name.replaceAll(" ", "-")}-assessment.csv`;

    return new Response(`${CSV_BOM}${rows.join("\n")}`, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": buildContentDisposition(filename),
        "Cache-Control": "private, no-store",
      },
    });
  });
}
