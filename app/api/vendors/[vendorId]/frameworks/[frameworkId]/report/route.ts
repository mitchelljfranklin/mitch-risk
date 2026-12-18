import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";
import { generateFrameworkReportPdf } from "@/lib/framework-report";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ vendorId: string; frameworkId: string }> },
) {
  const { vendorId, frameworkId } = await params;
  return servePdfReport(request, {
    permissions: [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
    filename: `compliance-report-${vendorId}-${frameworkId}.pdf`,
    label: "Framework report",
    generate: () => generateFrameworkReportPdf(vendorId, frameworkId),
  });
}
