import { authResultHasPermission } from "@/lib/api-auth";
import { authenticateRequestSafe } from "@/lib/api-auth-safe";
import { apiError, runApiHandler } from "@/lib/api-response";
import { PERMISSIONS } from "@/lib/permissions";
import {
  getAssessmentVisibilityContext,
  getEvidence,
} from "@/lib/db/assessments";
import { buildEvidenceFileResponse } from "@/lib/evidence-file";
import { computeVisibleQuestionIds } from "@/lib/portal";
import { storage } from "@/lib/storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ evidenceId: string }> },
) {
  return runApiHandler(async () => {
    const auth = await authenticateRequestSafe(request, {
      applySessionRateLimit: false,
    });
    if (auth instanceof Response) return auth;
    if (!authResultHasPermission(auth, PERMISSIONS.ASSESSMENTS_VIEW)) {
      return apiError("Forbidden", 403);
    }

    const { evidenceId } = await params;
    const evidence = await getEvidence(evidenceId);
    if (!evidence) {
      return apiError("Not found", 404);
    }
    if (evidence.assessmentQuestionId) {
      const context = await getAssessmentVisibilityContext(
        evidence.assessmentId,
      );
      if (!context) {
        return apiError("Not found", 404);
      }
      const visibleQuestionIds = computeVisibleQuestionIds(
        context.questions,
        context.responses,
      );
      if (!visibleQuestionIds.has(evidence.assessmentQuestionId)) {
        return apiError("Not found", 404);
      }
    }

    let data: Buffer;
    try {
      data = await storage.read(evidence.storageKey);
    } catch (error) {
      console.error(
        `Error reading evidence file ${evidenceId}:`,
        error instanceof Error ? error.message : String(error),
      );
      return apiError("File not found", 404);
    }

    return buildEvidenceFileResponse({ request, evidence, data });
  });
}
