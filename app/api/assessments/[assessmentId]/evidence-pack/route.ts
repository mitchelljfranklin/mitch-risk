import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";
import { generateEvidencePackPdf } from "@/lib/evidence-pack-report";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ assessmentId: string }> },
) {
  const { assessmentId } = await params;
  return servePdfReport(request, {
    permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    filename: `evidence-pack-${assessmentId}-${new Date().toISOString().slice(0, 10)}.pdf`,
    label: "Audit evidence pack",
    generate: () => generateEvidencePackPdf(assessmentId),
  });
}
