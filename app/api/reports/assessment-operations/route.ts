import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";
import { generateAssessmentOperationsReportPdf } from "@/lib/assessment-operations-report";

export async function GET(request: Request) {
  return servePdfReport(request, {
    permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    filename: `assessment-operations-report-${new Date().toISOString().slice(0, 10)}.pdf`,
    label: "Assessment operations report",
    generate: () => generateAssessmentOperationsReportPdf(),
  });
}
