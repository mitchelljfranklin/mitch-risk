import { authResultHasPermission } from "@/lib/api-auth";
import { apiError } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import { findingsReportQuerySchema } from "@/lib/schemas/reports";
import { servePdfReport } from "@/lib/pdf/route";
import {
  generateFindingsReportPdf,
  type FindingsReportFilters,
} from "@/lib/findings-report";

export async function GET(request: Request) {
  let filters: FindingsReportFilters = {};
  return servePdfReport(request, {
    permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    filename: `risk-register-report-${new Date().toISOString().slice(0, 10)}.pdf`,
    label: "Risk register report",
    validate: (incomingRequest) => {
      const searchParameters = new URL(incomingRequest.url).searchParams;
      const parsed = findingsReportQuerySchema.safeParse({
        status: searchParameters.get("status") ?? undefined,
        severity: searchParameters.get("severity") ?? undefined,
        vendorId: searchParameters.get("vendorId") ?? undefined,
      });
      if (!parsed.success) {
        return apiError("Invalid query", 400);
      }
      filters = parsed.data;
      return null;
    },
    generate: (auth) =>
      generateFindingsReportPdf(
        authResultHasPermission(auth, PERMISSIONS.VENDORS_VIEW)
          ? filters
          : { ...filters, vendorId: undefined },
      ),
  });
}
