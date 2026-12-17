import { authResultHasPermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";
import { generateObligationsReportPdf } from "@/lib/obligations-report";

export async function GET(request: Request) {
  return servePdfReport(request, {
    permissions: [PERMISSIONS.VENDORS_VIEW],
    filename: `obligations-report-${new Date().toISOString().slice(0, 10)}.pdf`,
    label: "Obligations report",
    generate: (auth) =>
      generateObligationsReportPdf({
        includeReassessments: authResultHasPermission(
          auth,
          PERMISSIONS.ASSESSMENTS_VIEW,
        ),
      }),
  });
}
