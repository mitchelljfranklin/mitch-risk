import { PERMISSIONS } from "@/lib/permissions";
import { servePdfReport } from "@/lib/pdf/route";
import { generateAssessmentPdf } from "@/lib/pdf-report";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ assessmentId: string }> },
) {
  const { assessmentId } = await params;
  return servePdfReport(request, {
    permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
    filename: `assessment-${assessmentId}.pdf`,
    label: "Assessment report",
    generate: async () => {
      try {
        return await generateAssessmentPdf(assessmentId);
      } catch (error) {
        if ((error as Error).message === "Assessment not found") {
          return null;
        }
        throw error;
      }
    },
  });
}
