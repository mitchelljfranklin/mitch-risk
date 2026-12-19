import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";
import { generateFrameworkPortfolioReportPdf } from "@/lib/framework-portfolio-report";

export async function GET(request: Request) {
  return servePdfReport(request, {
    permissions: [PERMISSIONS.FRAMEWORKS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
    filename: `framework-compliance-report-${new Date().toISOString().slice(0, 10)}.pdf`,
    label: "Framework compliance report",
    generate: () => generateFrameworkPortfolioReportPdf(),
  });
}
