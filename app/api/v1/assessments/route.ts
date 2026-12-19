import { authenticateRequest, authResultHasPermission } from "@/lib/api-auth";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import {
  listAssessments,
  listAssessmentsForExport,
} from "@/lib/db/assessments";
import { parseAssessmentApiFilters } from "@/lib/schemas/list-filters";
import { CSV_BOM, csvEscape } from "@/lib/utils";

export async function GET(request: Request) {
  return runApiHandler(async () => {
    const auth = await authenticateRequest(request);
    if (!auth) return apiError("Unauthorized", 401);
    if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_VIEW))
      return apiError("Forbidden", 403);

    const { searchParams } = new URL(request.url);

    const {
      page: requestedPage,
      pageSize: requestedPageSize,
      ...filters
    } = parseAssessmentApiFilters({
      query: searchParams.get("query"),
      status: searchParams.get("status"),
      vendorId: searchParams.get("vendorId"),
      fromDate: searchParams.get("fromDate"),
      toDate: searchParams.get("toDate"),
      overdue: searchParams.get("overdue"),
      page: searchParams.get("page"),
      pageSize: searchParams.get("pageSize"),
    });
    const format = searchParams.get("format") ?? "json";
    const isCsv = format === "csv";

    let assessments: Awaited<ReturnType<typeof listAssessmentsForExport>>;
    let page = 1;
    let pageSize = 0;
    let totalCount = 0;

    if (isCsv) {
      assessments = await listAssessmentsForExport(filters);
      pageSize = assessments.length;
      totalCount = assessments.length;
    } else {
      const result = await listAssessments({
        ...filters,
        page: requestedPage,
        pageSize: requestedPageSize,
      });
      assessments = result.assessments;
      page = result.page;
      pageSize = result.pageSize;
      totalCount = result.totalCount;
    }

    const entries = assessments.map((assessment) => ({
      id: assessment.id,
      title: assessment.title,
      vendorId: assessment.vendorId,
      vendorName: assessment.vendor.name,
      status: assessment.status,
      score: assessment.score,
      dueDate: assessment.dueDate,
      sentAt: assessment.sentAt,
      submittedAt: assessment.submittedAt,
      templateName: assessment.template?.name ?? null,
      templateVersion: assessment.template?.version ?? null,
      reviewerName: assessment.reviewer?.name ?? null,
      recurrence: assessment.recurrence,
      nextRunAt: assessment.nextRunAt,
    }));

    if (format === "csv") {
      const headers = [
        "id",
        "title",
        "vendorId",
        "vendorName",
        "status",
        "score",
        "dueDate",
        "sentAt",
        "submittedAt",
        "templateName",
        "templateVersion",
        "reviewerName",
        "recurrence",
        "nextRunAt",
      ];
      const dateHeaders = new Set([
        "dueDate",
        "sentAt",
        "submittedAt",
        "nextRunAt",
      ]);
      const csvRows = entries.map((entry) =>
        headers
          .map((header) => {
            const cellValue = entry[header as keyof typeof entry];
            if (dateHeaders.has(header) && cellValue instanceof Date) {
              return csvEscape(cellValue.toISOString().slice(0, 10));
            }
            return csvEscape(cellValue ?? "");
          })
          .join(","),
      );
      const csv = [headers.map(csvEscape).join(","), ...csvRows].join("\n");
      return new Response(`${CSV_BOM}${csv}`, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=assessments.csv",
        },
      });
    }

    return Response.json({ entries, page, pageSize, totalCount });
  });
}
