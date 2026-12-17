import { authResultHasPermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { generatePortfolioPdf } from "@/lib/portfolio-report";
import { servePdfReport } from "@/lib/pdf/route";

export async function GET(request: Request) {
  const filename = `portfolio-report-${new Date().toISOString().slice(0, 10)}.pdf`;
  return servePdfReport(request, {
    permissions: [PERMISSIONS.VENDORS_VIEW],
    filename,
    label: "Portfolio report",
    generate: (auth) =>
      generatePortfolioPdf({
        includeAssessmentData: authResultHasPermission(
          auth,
          PERMISSIONS.ASSESSMENTS_VIEW,
        ),
        includeFailedEmails: authResultHasPermission(
          auth,
          PERMISSIONS.SETTINGS_MANAGE,
        ),
      }),
  });
}
