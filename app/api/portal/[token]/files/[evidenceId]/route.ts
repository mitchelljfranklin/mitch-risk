import { headers } from "next/headers";

import { RateLimitedError } from "@/lib/api-errors";
import { apiError, runApiHandler } from "@/lib/api-response";
import {
  getAssessmentVisibilityContext,
  getEvidence,
} from "@/lib/db/assessments";
import { buildEvidenceFileResponse } from "@/lib/evidence-file";
import { getClientIp } from "@/lib/client-ip";
import {
  computeVisibleQuestionIds,
  PORTAL_FILE_RATE_LIMIT_PER_MIN,
} from "@/lib/portal";
import { authorizePortalAccess } from "@/lib/portal-access";
import { rateLimitWithRetryAfter } from "@/lib/rate-limit";
import { storage } from "@/lib/storage";

export async function GET(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ token: string; evidenceId: string }>;
  },
) {
  return runApiHandler(async () => {
    const { token, evidenceId } = await params;
    const requestHeaders = await headers();
    const rateLimitResult = rateLimitWithRetryAfter(
      "portal-file",
      getClientIp(requestHeaders),
      PORTAL_FILE_RATE_LIMIT_PER_MIN,
    );
    if (!rateLimitResult.allowed) {
      throw new RateLimitedError(rateLimitResult.retryAfterSeconds);
    }

    const access = await authorizePortalAccess(token);
    if (!access.ok) {
      return apiError("Not found", 404);
    }

    const evidence = await getEvidence(evidenceId);
    if (!evidence || evidence.assessmentId !== access.assessment.id) {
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
        `Error reading portal evidence file ${evidenceId}:`,
        error instanceof Error ? error.message : String(error),
      );
      return apiError("File not found", 404);
    }

    return buildEvidenceFileResponse({ request, evidence, data });
  });
}
