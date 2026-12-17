import { authResultHasPermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";
import { generateVendorReportPdf } from "@/lib/vendor-report";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ vendorId: string }> },
) {
  const { vendorId } = await params;
  return servePdfReport(request, {
    permissions: [PERMISSIONS.VENDORS_VIEW],
    filename: `vendor-report-${vendorId}-${new Date().toISOString().slice(0, 10)}.pdf`,
    label: "Vendor report",
    generate: (auth) =>
      generateVendorReportPdf(vendorId, {
        includeAssessmentData: authResultHasPermission(
          auth,
          PERMISSIONS.ASSESSMENTS_VIEW,
        ),
      }),
  });
}
