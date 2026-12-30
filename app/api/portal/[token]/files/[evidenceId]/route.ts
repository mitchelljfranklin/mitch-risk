import { headers } from "next/headers";

import {
  getAssessmentVisibilityContext,
  getEvidence,
} from "@/lib/db/assessments";
import { buildEvidenceFileResponse } from "@/lib/evidence-file";
import { getClientIp } from "@/lib/client-ip";
import { computeVisibleQuestionIds } from "@/lib/portal";
import { authorizePortalAccess } from "@/lib/portal-access";
import { rateLimit } from "@/lib/rate-limit";
import { getAssessmentSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";

export async function GET(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ token: string; evidenceId: string }>;
  },
) {
  const { token, evidenceId } = await params;
  const requestHeaders = await headers();
  const settings = await getAssessmentSettings();
  if (
    !rateLimit(
      "portal-file",
      getClientIp(requestHeaders),
      settings.portalPageLoadsPerMin,
    )
  ) {
    return new Response("Too many requests", { status: 429 });
  }

  const access = await authorizePortalAccess(token);
  if (!access.ok) {
    return new Response("Not found", { status: 404 });
  }

  const evidence = await getEvidence(evidenceId);
  if (!evidence || evidence.assessmentId !== access.assessment.id) {
    return new Response("Not found", { status: 404 });
  }
  if (evidence.assessmentQuestionId) {
    const context = await getAssessmentVisibilityContext(evidence.assessmentId);
    if (!context) {
      return new Response("Not found", { status: 404 });
    }
    const visibleQuestionIds = computeVisibleQuestionIds(
      context.questions,
      context.responses,
    );
    if (!visibleQuestionIds.has(evidence.assessmentQuestionId)) {
      return new Response("Not found", { status: 404 });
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
    return new Response("File not found", { status: 404 });
  }

  return buildEvidenceFileResponse({ request, evidence, data });
}
